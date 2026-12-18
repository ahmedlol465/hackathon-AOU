export interface LlmMessage { role: "system" | "user" | "assistant"; content: string }

/** The generation graph depends on this interface, never on a specific model vendor. */
export interface LLMProvider {
  complete(messages: LlmMessage[]): Promise<string>;
  onUsage?: (record: UsageRecord) => void;
  /** Current route health, without credentials. */
  routeStatus?: () => ProviderRouteStatus[];
}

export interface LlmConfig {
  baseUrl: string;
  apiKey: string;
  model: string;
  timeoutMs?: number;
  retries?: number;
  /** Minimum gap between two calls, to pace a free-tier route. */
  paceMs?: number;
  /** Internal: route pools handle 429s by cooling this route and trying another. */
  failFastOn429?: boolean;
}

export interface LlmRouteConfig extends LlmConfig {
  id: string;
  adapter: string;
}

const DEFAULT_BASE_URL = "https://openrouter.ai/api/v1";
const DEFAULT_MODEL = "baidu/ernie-5.5-flash-preview:free";
const DEFAULT_RATE_LIMIT_BACKOFF_MS = 24 * 60 * 60 * 1000;
const MAX_PROVIDER_RETRY_AFTER_MS = 24 * 60 * 60 * 1000;

function envNumber(env: NodeJS.ProcessEnv, key: string, fallback: number) {
  const value = Number(env[key] ?? fallback);
  if (!Number.isFinite(value) || value < 0) throw new Error(`${key} must be a non-negative number`);
  return value;
}

function routeConfig(value: unknown, index: number, env: NodeJS.ProcessEnv): LlmRouteConfig {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new Error(`LLM_PROVIDERS_JSON route ${index + 1} must be an object`);
  }
  const raw = value as Record<string, unknown>;
  const id = typeof raw.id === "string" && raw.id.trim() ? raw.id.trim() : `route-${index + 1}`;
  const adapter = typeof raw.adapter === "string" && raw.adapter.trim() ? raw.adapter.trim() : "openai-compatible";
  const apiKey = typeof raw.apiKey === "string" ? raw.apiKey.trim() : "";
  if (!apiKey) throw new Error(`LLM_PROVIDERS_JSON route ${id} is missing apiKey`);
  const baseUrl = typeof raw.baseUrl === "string" && raw.baseUrl.trim() ? raw.baseUrl.trim() : (env.LLM_BASE_URL ?? DEFAULT_BASE_URL);
  const model = typeof raw.model === "string" && raw.model.trim() ? raw.model.trim() : (env.LLM_MODEL ?? DEFAULT_MODEL);
  const numeric = (name: string, fallback: number) => raw[name] === undefined ? fallback : Number(raw[name]);
  const timeoutMs = numeric("timeoutMs", envNumber(env, "LLM_TIMEOUT_MS", 30_000));
  const retries = numeric("retries", envNumber(env, "LLM_RETRIES", 3));
  const paceMs = numeric("paceMs", envNumber(env, "LLM_PACING_MS", 1_500));
  for (const [name, number] of Object.entries({ timeoutMs, retries, paceMs })) {
    if (!Number.isFinite(number) || number < 0) throw new Error(`LLM_PROVIDERS_JSON route ${id} has an invalid ${name}`);
  }
  return { id, adapter, baseUrl, apiKey, model, timeoutMs, retries, paceMs };
}

/** Parse the secret route list. Empty/missing JSON falls back to the old single-key variables. */
export function llmConfigsFromEnv(env: NodeJS.ProcessEnv = process.env): LlmRouteConfig[] | null {
  const raw = env.LLM_PROVIDERS_JSON?.trim();
  if (raw) {
    let parsed: unknown;
    try { parsed = JSON.parse(raw); }
    catch { throw new Error("LLM_PROVIDERS_JSON must be valid JSON"); }
    const candidates = Array.isArray(parsed)
      ? parsed
      : parsed && typeof parsed === "object" && !Array.isArray(parsed) && "providers" in parsed
        ? (parsed as { providers: unknown }).providers
        : [parsed];
    if (!Array.isArray(candidates)) throw new Error("LLM_PROVIDERS_JSON must be a route object or an array of route objects");
    if (candidates.length) return candidates.map((value, index) => routeConfig(value, index, env));
  }
  const rawKey = env.LLM_API_KEY?.trim();
  if (!rawKey) return null;
  // Keep the old single-key behavior for deployments that used a comma-separated value by mistake.
  const apiKey = rawKey.split(/[\s,]+/)[0] ?? "";
  if (!apiKey) return null;
  return [{
    id: "legacy",
    adapter: "openai-compatible",
    baseUrl: env.LLM_BASE_URL ?? DEFAULT_BASE_URL,
    apiKey,
    model: env.LLM_MODEL ?? DEFAULT_MODEL,
    timeoutMs: envNumber(env, "LLM_TIMEOUT_MS", 30_000),
    retries: envNumber(env, "LLM_RETRIES", 3),
    paceMs: envNumber(env, "LLM_PACING_MS", 1_500),
  }];
}

/** Kept for scripts that explicitly instantiate one compatible route. */
export function llmConfigFromEnv(env: NodeJS.ProcessEnv = process.env): LlmConfig | null {
  const route = llmConfigsFromEnv(env)?.[0];
  return route ? { ...route, failFastOn429: false } : null;
}

/** One LLM call's cost/latency record. Token counts are null when the provider omits them. */
export interface UsageRecord {
  at: string;
  model: string;
  promptTokens: number | null;
  completionTokens: number | null;
  latencyMs: number;
  ok: boolean;
  error: string | null;
  /** The business the call was made for, when the call site knew one. */
  businessId?: string | null;
}

/** A provider refusal, with the HTTP status and any useful wait encoded for the router. */
export class LLMProviderError extends Error {
  readonly retryable: boolean;
  constructor(message: string, readonly status: number, readonly retryAfterMs?: number) {
    super(message);
    this.name = "LLMProviderError";
    this.retryable = status === 429 || status >= 500;
  }
}

export interface ProviderRouteStatus {
  id: string;
  status: "available" | "parked";
  retryAt: string | null;
}

/** The pool has tried every route and all are cooling down on 429s. The durable queue owns the wait. */
export class LLMRateLimitError extends LLMProviderError {
  constructor(message: string, retryAfterMs: number, readonly routes: ProviderRouteStatus[] = []) {
    super(message, 429, retryAfterMs);
    this.name = "LLMRateLimitError";
  }
}

/** The provider's reason for refusing, without the key and without a wall of JSON. */
function redactDetail(body: string, apiKey: string): string {
  const withoutKey = apiKey ? body.split(apiKey).join("[redacted]") : body;
  const redacted = withoutKey.replace(/AIza[0-9A-Za-z_-]{10,}/g, "[redacted]").replace(/\s+/g, " ").trim();
  return redacted.slice(0, 300);
}

function retryAfterMs(body: string, headers?: Headers): number | undefined {
  const retryHeader = headers?.get("retry-after");
  if (retryHeader) {
    const seconds = Number(retryHeader);
    const ms = Number.isFinite(seconds) && seconds > 0
      ? seconds * 1000
      : Number.isFinite(Date.parse(retryHeader)) ? Date.parse(retryHeader) - Date.now() : 0;
    if (ms > 0) return Math.min(MAX_PROVIDER_RETRY_AFTER_MS, ms);
  }
  const match = body.match(/"retryDelay"\s*:\s*"(\d+(?:\.\d+)?)s"/) ?? body.match(/quota_reset["'\s:]+"?(\d+)s/);
  const ms = match ? Math.ceil(Number(match[1]) * 1000) : NaN;
  return Number.isFinite(ms) && ms > 0 ? Math.min(MAX_PROVIDER_RETRY_AFTER_MS, ms) : undefined;
}

export class OpenAICompatibleProvider implements LLMProvider {
  onUsage?: (record: UsageRecord) => void;
  constructor(
    private cfg: LlmConfig,
    private fetchFn: typeof fetch = fetch,
    private sleep: (ms: number) => Promise<void> = (ms) => new Promise((r) => setTimeout(r, ms)),
  ) {}
  private key() { return this.cfg.apiKey.trim().split(/[\s,]+/)[0] ?? ""; }
  /** Reserve a paced start slot before sleeping, so concurrent calls cannot all pass together. */
  private nextCallAt = 0;
  private async pace() {
    const now = Date.now();
    const startedAt = Math.max(now, this.nextCallAt);
    this.nextCallAt = startedAt + (this.cfg.paceMs ?? 0);
    if (startedAt > now) await this.sleep(startedAt - now);
  }

  async complete(messages: LlmMessage[]) {
    const retries = this.cfg.retries ?? 2;
    const timeoutMs = this.cfg.timeoutMs ?? 30_000;
    const url = `${this.cfg.baseUrl.replace(/\/$/, "")}/chat/completions`;
    let err: unknown;
    for (let attempt = 0; attempt <= retries; attempt++) {
      await this.pace();
      const started = Date.now();
      const key = this.key();
      try {
        const res = await this.fetchFn(url, {
          method: "POST",
          headers: { "content-type": "application/json", authorization: `Bearer ${key}` },
          body: JSON.stringify({ model: this.cfg.model, messages, temperature: 0.4 }),
          signal: AbortSignal.timeout(timeoutMs),
        });
        if (!res.ok) {
          const body = await res.text().catch(() => "");
          const detail = redactDetail(body, key);
          const retryable = res.status === 429 || res.status >= 500;
          const base = res.status === 429 ? "LLM request failed: 429 (provider rate limit)" : `LLM request failed: ${res.status}`;
          const error = new LLMProviderError(detail ? `${base}: ${detail}` : base, res.status, retryAfterMs(body, res.headers));
          err = error;
          if (res.status === 429 && this.cfg.failFastOn429) {
            this.onUsage?.({ at: new Date().toISOString(), model: this.cfg.model, promptTokens: null, completionTokens: null, latencyMs: Date.now() - started, ok: false, error: error.message.slice(0, 300) });
            throw error;
          }
          if (!retryable) throw error;
          throw error;
        }
        const data = (await res.json()) as {
          choices?: { message?: { content?: string } }[];
          usage?: { prompt_tokens?: number; completion_tokens?: number };
        };
        const text = data.choices?.[0]?.message?.content;
        if (!text) throw new Error("LLM returned no content");
        this.onUsage?.({
          at: new Date().toISOString(), model: this.cfg.model,
          promptTokens: data.usage?.prompt_tokens ?? null, completionTokens: data.usage?.completion_tokens ?? null,
          latencyMs: Date.now() - started, ok: true, error: null,
        });
        return text;
      } catch (e) {
        err = e;
        const status = (e as { status?: number }).status;
        if (status === 429 && this.cfg.failFastOn429) break;
        const retryable = (e as { retryable?: boolean }).retryable ?? !(e instanceof Error && e.message.startsWith("LLM request failed: 4"));
        if (attempt >= retries || !retryable) break;
        const wait = (e as { retryAfterMs?: number }).retryAfterMs ?? 1000 * 4 ** attempt;
        await this.sleep(Math.min(MAX_PROVIDER_RETRY_AFTER_MS, wait));
      }
    }
    if (!((err as { status?: number }).status === 429 && this.cfg.failFastOn429)) {
      this.onUsage?.({
        at: new Date().toISOString(), model: this.cfg.model, promptTokens: null, completionTokens: null,
        latencyMs: 0, ok: false, error: (err as Error).message.slice(0, 300),
      });
    }
    throw err;
  }
}

export interface RoutedLLMRoute { id: string; provider: LLMProvider }
interface LiveRoute extends RoutedLLMRoute { cooldownUntil: number }

/**
 * Provider-neutral round-robin route pool. A 429 cools only that route and immediately tries the
 * next healthy one. If every route is cooling down, a typed error lets the durable post queue defer
 * the run until the earliest route can be tried again.
 */
export class RoutedLLMProvider implements LLMProvider {
  onUsage?: (record: UsageRecord) => void;
  private routes: LiveRoute[];
  private cursor = 0;
  constructor(routes: RoutedLLMRoute[]) {
    if (!routes.length) throw new Error("At least one LLM route is required");
    this.routes = routes.map((route) => {
      route.provider.onUsage = (record) => this.onUsage?.(record);
      return { ...route, cooldownUntil: 0 };
    });
  }

  routeStatus(): ProviderRouteStatus[] {
    const now = Date.now();
    return this.routes.map((route) => ({
      id: route.id,
      status: route.cooldownUntil > now ? "parked" : "available",
      retryAt: route.cooldownUntil > now ? new Date(route.cooldownUntil).toISOString() : null,
    }));
  }

  async complete(messages: LlmMessage[]) {
    const now = Date.now();
    const startCursor = this.cursor;
    const failures: { id: string; message: string }[] = [];
    for (let offset = 0; offset < this.routes.length; offset++) {
      const index = (startCursor + offset) % this.routes.length;
      const route = this.routes[index]!;
      if (route.cooldownUntil > now) continue;

/** The generation graph depends on this interface, never on a specific model vendor. */
export interface LLMProvider {
  complete(messages: LlmMessage[]): Promise<string>;
  onUsage?: (record: UsageRecord) => void;
  /** Current route health, without credentials. */
  routeStatus?: () => ProviderRouteStatus[];
}

export interface LlmConfig {
  baseUrl: string;
  apiKey: string;
  model: string;
  timeoutMs?: number;
  retries?: number;
  /** Minimum gap between two calls, to pace a free-tier route. */
  paceMs?: number;
  /** Internal: route pools handle 429s by cooling this route and trying another. */
  failFastOn429?: boolean;
}

export interface LlmRouteConfig extends LlmConfig {
  id: string;
  adapter: string;
}

const DEFAULT_BASE_URL = "https://openrouter.ai/api/v1";
const DEFAULT_MODEL = "baidu/ernie-5.5-flash-preview:free";
const DEFAULT_RATE_LIMIT_BACKOFF_MS = 24 * 60 * 60 * 1000;
const MAX_PROVIDER_RETRY_AFTER_MS = 24 * 60 * 60 * 1000;

function envNumber(env: NodeJS.ProcessEnv, key: string, fallback: number) {
  const value = Number(env[key] ?? fallback);
  if (!Number.isFinite(value) || value < 0) throw new Error(`${key} must be a non-negative number`);
  return value;
}

function routeConfig(value: unknown, index: number, env: NodeJS.ProcessEnv): LlmRouteConfig {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new Error(`LLM_PROVIDERS_JSON route ${index + 1} must be an object`);
  }
  const raw = value as Record<string, unknown>;
  const id = typeof raw.id === "string" && raw.id.trim() ? raw.id.trim() : `route-${index + 1}`;
  const adapter = typeof raw.adapter === "string" && raw.adapter.trim() ? raw.adapter.trim() : "openai-compatible";
  const apiKey = typeof raw.apiKey === "string" ? raw.apiKey.trim() : "";
  if (!apiKey) throw new Error(`LLM_PROVIDERS_JSON route ${id} is missing apiKey`);
  const baseUrl = typeof raw.baseUrl === "string" && raw.baseUrl.trim() ? raw.baseUrl.trim() : (env.LLM_BASE_URL ?? DEFAULT_BASE_URL);
  const model = typeof raw.model === "string" && raw.model.trim() ? raw.model.trim() : (env.LLM_MODEL ?? DEFAULT_MODEL);
  const numeric = (name: string, fallback: number) => raw[name] === undefined ? fallback : Number(raw[name]);
  const timeoutMs = numeric("timeoutMs", envNumber(env, "LLM_TIMEOUT_MS", 30_000));
  const retries = numeric("retries", envNumber(env, "LLM_RETRIES", 3));
  const paceMs = numeric("paceMs", envNumber(env, "LLM_PACING_MS", 1_500));
  for (const [name, number] of Object.entries({ timeoutMs, retries, paceMs })) {
    if (!Number.isFinite(number) || number < 0) throw new Error(`LLM_PROVIDERS_JSON route ${id} has an invalid ${name}`);
  }
  return { id, adapter, baseUrl, apiKey, model, timeoutMs, retries, paceMs };
}

/** Parse the secret route list. Empty/missing JSON falls back to the old single-key variables. */
export function llmConfigsFromEnv(env: NodeJS.ProcessEnv = process.env): LlmRouteConfig[] | null {
  const raw = env.LLM_PROVIDERS_JSON?.trim();
  if (raw) {
    let parsed: unknown;
    try { parsed = JSON.parse(raw); }
    catch { throw new Error("LLM_PROVIDERS_JSON must be valid JSON"); }
    const candidates = Array.isArray(parsed)
      ? parsed
      : parsed && typeof parsed === "object" && !Array.isArray(parsed) && "providers" in parsed
        ? (parsed as { providers: unknown }).providers
        : [parsed];
    if (!Array.isArray(candidates)) throw new Error("LLM_PROVIDERS_JSON must be a route object or an array of route objects");
    if (candidates.length) return candidates.map((value, index) => routeConfig(value, index, env));
  }
  const rawKey = env.LLM_API_KEY?.trim();
  if (!rawKey) return null;
  // Keep the old single-key behavior for deployments that used a comma-separated value by mistake.
  const apiKey = rawKey.split(/[\s,]+/)[0] ?? "";
  if (!apiKey) return null;
  return [{
    id: "legacy",
    adapter: "openai-compatible",
    baseUrl: env.LLM_BASE_URL ?? DEFAULT_BASE_URL,
    apiKey,
    model: env.LLM_MODEL ?? DEFAULT_MODEL,
    timeoutMs: envNumber(env, "LLM_TIMEOUT_MS", 30_000),
    retries: envNumber(env, "LLM_RETRIES", 3),
    paceMs: envNumber(env, "LLM_PACING_MS", 1_500),
  }];
}

/** Kept for scripts that explicitly instantiate one compatible route. */
export function llmConfigFromEnv(env: NodeJS.ProcessEnv = process.env): LlmConfig | null {
  const route = llmConfigsFromEnv(env)?.[0];
  return route ? { ...route, failFastOn429: false } : null;
}

/** One LLM call's cost/latency record. Token counts are null when the provider omits them. */
export interface UsageRecord {
  at: string;
  model: string;
  promptTokens: number | null;
  completionTokens: number | null;
  latencyMs: number;
  ok: boolean;
  error: string | null;
  /** The business the call was made for, when the call site knew one. */
  businessId?: string | null;
}

/** A provider refusal, with the HTTP status and any useful wait encoded for the router. */
export class LLMProviderError extends Error {
  readonly retryable: boolean;
  constructor(message: string, readonly status: number, readonly retryAfterMs?: number) {
    super(message);
    this.name = "LLMProviderError";
    this.retryable = status === 429 || status >= 500;
  }
}

export interface ProviderRouteStatus {
  id: string;
  status: "available" | "parked";
  retryAt: string | null;
}

/** The pool has tried every route and all are cooling down on 429s. The durable queue owns the wait. */
export class LLMRateLimitError extends LLMProviderError {
  constructor(message: string, retryAfterMs: number, readonly routes: ProviderRouteStatus[] = []) {
    super(message, 429, retryAfterMs);
    this.name = "LLMRateLimitError";
  }
}

/** The provider's reason for refusing, without the key and without a wall of JSON. */
function redactDetail(body: string, apiKey: string): string {
  const withoutKey = apiKey ? body.split(apiKey).join("[redacted]") : body;
  const redacted = withoutKey.replace(/AIza[0-9A-Za-z_-]{10,}/g, "[redacted]").replace(/\s+/g, " ").trim();
  return redacted.slice(0, 300);
}

function retryAfterMs(body: string, headers?: Headers): number | undefined {
  const retryHeader = headers?.get("retry-after");
  if (retryHeader) {
    const seconds = Number(retryHeader);
    const ms = Number.isFinite(seconds) && seconds > 0
      ? seconds * 1000
      : Number.isFinite(Date.parse(retryHeader)) ? Date.parse(retryHeader) - Date.now() : 0;
    if (ms > 0) return Math.min(MAX_PROVIDER_RETRY_AFTER_MS, ms);
  }
  const match = body.match(/"retryDelay"\s*:\s*"(\d+(?:\.\d+)?)s"/) ?? body.match(/quota_reset["'\s:]+"?(\d+)s/);
  const ms = match ? Math.ceil(Number(match[1]) * 1000) : NaN;
  return Number.isFinite(ms) && ms > 0 ? Math.min(MAX_PROVIDER_RETRY_AFTER_MS, ms) : undefined;
}

export class OpenAICompatibleProvider implements LLMProvider {
  onUsage?: (record: UsageRecord) => void;
  constructor(
    private cfg: LlmConfig,
    private fetchFn: typeof fetch = fetch,
    private sleep: (ms: number) => Promise<void> = (ms) => new Promise((r) => setTimeout(r, ms)),
  ) {}
  private key() { return this.cfg.apiKey.trim().split(/[\s,]+/)[0] ?? ""; }
  /** Reserve a paced start slot before sleeping, so concurrent calls cannot all pass together. */
  private nextCallAt = 0;
  private async pace() {
    const now = Date.now();
    const startedAt = Math.max(now, this.nextCallAt);
    this.nextCallAt = startedAt + (this.cfg.paceMs ?? 0);
    if (startedAt > now) await this.sleep(startedAt - now);
  }

  async complete(messages: LlmMessage[]) {
    const retries = this.cfg.retries ?? 2;
    const timeoutMs = this.cfg.timeoutMs ?? 30_000;
    const url = `${this.cfg.baseUrl.replace(/\/$/, "")}/chat/completions`;
    let err: unknown;
    for (let attempt = 0; attempt <= retries; attempt++) {
      await this.pace();
      const started = Date.now();
      const key = this.key();
      try {
        const res = await this.fetchFn(url, {
          method: "POST",
          headers: { "content-type": "application/json", authorization: `Bearer ${key}` },
          body: JSON.stringify({ model: this.cfg.model, messages, temperature: 0.4 }),
          signal: AbortSignal.timeout(timeoutMs),
        });
        if (!res.ok) {
          const body = await res.text().catch(() => "");
          const detail = redactDetail(body, key);
          const retryable = res.status === 429 || res.status >= 500;
          const base = res.status === 429 ? "LLM request failed: 429 (provider rate limit)" : `LLM request failed: ${res.status}`;
          const error = new LLMProviderError(detail ? `${base}: ${detail}` : base, res.status, retryAfterMs(body, res.headers));
          err = error;
          if (res.status === 429 && this.cfg.failFastOn429) {
            this.onUsage?.({ at: new Date().toISOString(), model: this.cfg.model, promptTokens: null, completionTokens: null, latencyMs: Date.now() - started, ok: false, error: error.message.slice(0, 300) });
            throw error;
          }
          if (!retryable) throw error;
          throw error;
        }
        const data = (await res.json()) as {
          choices?: { message?: { content?: string } }[];
          usage?: { prompt_tokens?: number; completion_tokens?: number };
        };
        const text = data.choices?.[0]?.message?.content;
        if (!text) throw new Error("LLM returned no content");
        this.onUsage?.({
          at: new Date().toISOString(), model: this.cfg.model,
          promptTokens: data.usage?.prompt_tokens ?? null, completionTokens: data.usage?.completion_tokens ?? null,
          latencyMs: Date.now() - started, ok: true, error: null,
        });
        return text;
      } catch (e) {
        err = e;
        const status = (e as { status?: number }).status;
        if (status === 429 && this.cfg.failFastOn429) break;
        const retryable = (e as { retryable?: boolean }).retryable ?? !(e instanceof Error && e.message.startsWith("LLM request failed: 4"));
        if (attempt >= retries || !retryable) break;
        const wait = (e as { retryAfterMs?: number }).retryAfterMs ?? 1000 * 4 ** attempt;
        await this.sleep(Math.min(MAX_PROVIDER_RETRY_AFTER_MS, wait));
      }
    }
    if (!((err as { status?: number }).status === 429 && this.cfg.failFastOn429)) {
      this.onUsage?.({
        at: new Date().toISOString(), model: this.cfg.model, promptTokens: null, completionTokens: null,
        latencyMs: 0, ok: false, error: (err as Error).message.slice(0, 300),
      });
    }
    throw err;
  }
}

export interface RoutedLLMRoute { id: string; provider: LLMProvider }
interface LiveRoute extends RoutedLLMRoute { cooldownUntil: number }

/**
 * Provider-neutral round-robin route pool. A 429 cools only that route and immediately tries the
 * next healthy one. If every route is cooling down, a typed error lets the durable post queue defer
 * the run until the earliest route can be tried again.
 */
export class RoutedLLMProvider implements LLMProvider {
  onUsage?: (record: UsageRecord) => void;
  private routes: LiveRoute[];
  private cursor = 0;
  constructor(routes: RoutedLLMRoute[]) {
    if (!routes.length) throw new Error("At least one LLM route is required");
    this.routes = routes.map((route) => {
      route.provider.onUsage = (record) => this.onUsage?.(record);
      return { ...route, cooldownUntil: 0 };
    });
  }

  routeStatus(): ProviderRouteStatus[] {
    const now = Date.now();
    return this.routes.map((route) => ({
      id: route.id,
      status: route.cooldownUntil > now ? "parked" : "available",
      retryAt: route.cooldownUntil > now ? new Date(route.cooldownUntil).toISOString() : null,
    }));
  }

  async complete(messages: LlmMessage[]) {
    const now = Date.now();
    const startCursor = this.cursor;
    const failures: { id: string; message: string }[] = [];
    for (let offset = 0; offset < this.routes.length; offset++) {
      const index = (startCursor + offset) % this.routes.length;
      const route = this.routes[index]!;
      if (route.cooldownUntil > now) continue;
      try {
        const result = await route.provider.complete(messages);
        this.cursor = (index + 1) % this.routes.length;
        return result;
      } catch (e) {
        const error = e as { status?: number; retryAfterMs?: number; message?: string };
        if (error.status !== 429) throw e;
        const waitMs = Math.max(1_000, error.retryAfterMs ?? DEFAULT_RATE_LIMIT_BACKOFF_MS);
        route.cooldownUntil = Math.max(route.cooldownUntil, Date.now() + waitMs);
        const retryAt = new Date(route.cooldownUntil).toISOString();
        console.warn(`LLM route parked: ${route.id} until ${retryAt} (429; ${error.retryAfterMs ? "provider reset" : "24-hour fallback"})`);
        failures.push({ id: route.id, message: (error.message ?? "429 rate limit").slice(0, 180) });
        this.cursor = (index + 1) % this.routes.length;
      }
    }
    const availableAt = Math.min(...this.routes.map((route) => route.cooldownUntil));
    const delay = Math.max(1_000, availableAt - Date.now());
    const detail = failures.length ? ` ${failures.map((failure) => `${failure.id}: ${failure.message}`).join(" | ")}` : "";
    const routes = this.routeStatus();
    const parked = routes.filter((route) => route.status === "parked").map((route) => `${route.id} parked until ${route.retryAt}`).join(", ");
    throw new LLMRateLimitError(`All configured LLM routes are rate-limited. ${parked}.${detail}`, delay, routes);
  }
}

const adapterFactories: Record<string, (route: LlmRouteConfig) => LLMProvider> = {
  "openai-compatible": (route) => new OpenAICompatibleProvider({ ...route, failFastOn429: true }),
};

export function llmProviderFromEnv(env: NodeJS.ProcessEnv = process.env): LLMProvider | null {
  const routes = llmConfigsFromEnv(env);
  if (!routes) return null;
  const providers = routes.map((route) => {
    const create = adapterFactories[route.adapter];
    if (!create) throw new Error(`Unsupported LLM adapter for route ${route.id}: ${route.adapter}`);
    return { id: route.id, provider: create(route) };
  });
  return new RoutedLLMProvider(providers);
}

/** Test double: returns scripted replies in order, records calls. */
export class MockProvider implements LLMProvider {
  calls: LlmMessage[][] = [];
  constructor(private replies: string[] | ((m: LlmMessage[]) => string)) {}
  async complete(messages: LlmMessage[]) {
    this.calls.push(messages);
    if (typeof this.replies === "function") return this.replies(messages);
    const r = this.replies.shift();
    if (r === undefined) throw new Error("MockProvider out of replies");
    return r;
  }
}
