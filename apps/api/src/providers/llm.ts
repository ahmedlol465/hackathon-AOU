export interface LlmMessage { role: "system" | "user" | "assistant"; content: string }

/** Provider-agnostic. Any OpenAI-compatible API (OpenRouter, Groq, Gemini free tier...) fits. */
export interface LLMProvider { complete(messages: LlmMessage[]): Promise<string> }

export interface LlmConfig {
  baseUrl: string;
  apiKey: string;
  model: string;
  timeoutMs?: number;
  retries?: number;
  /** Minimum gap between two calls, so one run does not spend a free tier's minute in its first few prompts. */
  paceMs?: number;
}

export function llmConfigFromEnv(env: NodeJS.ProcessEnv = process.env): LlmConfig | null {
  if (!env.LLM_API_KEY) return null;
  return {
    baseUrl: env.LLM_BASE_URL ?? "https://openrouter.ai/api/v1",
    apiKey: env.LLM_API_KEY,
    model: env.LLM_MODEL ?? "baidu/ernie-5.5-flash-preview:free",
    timeoutMs: Number(env.LLM_TIMEOUT_MS ?? 30_000),
    retries: Number(env.LLM_RETRIES ?? 3),
    paceMs: Number(env.LLM_PACING_MS ?? 1500),
  };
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

/** The provider's reason for refusing, without the key and without a wall of JSON. */
function redactDetail(body: string, apiKey: string): string {
  const withoutKey = apiKey ? body.split(apiKey).join("[redacted]") : body;
  const redacted = withoutKey.replace(/AIza[0-9A-Za-z_-]{10,}/g, "[redacted]").replace(/\s+/g, " ").trim();
  return redacted.slice(0, 300);
}

export class OpenAICompatibleProvider implements LLMProvider {
  /** Called once per finished call (success or failure) with tokens and latency - the base for cost tracking. */
  onUsage?: (r: UsageRecord) => void;
  constructor(
    private cfg: LlmConfig,
    private fetchFn: typeof fetch = fetch,
    private sleep: (ms: number) => Promise<void> = (ms) => new Promise((r) => setTimeout(r, ms)),
  ) {}
  /** More than one key may be supplied, separated by commas or spaces, so one can rest while another works. */
  private keys() { return this.cfg.apiKey.split(/[\s,]+/).map((k) => k.trim()).filter(Boolean); }
  private cursor = 0;
  /** A key that hit a rate limit rests for a minute instead of failing the post. */
  private cooling = new Map<string, number>();
  private pickKey(): string {
    const keys = this.keys();
    const now = Date.now();
    const ready = keys.filter((k) => (this.cooling.get(k) ?? 0) <= now);
    if (ready.length) return ready[this.cursor++ % ready.length]!;
    // Every key is resting: use the one that has rested longest rather than refusing to try.
    const soonest = keys.reduce((best, k) => ((this.cooling.get(k) ?? 0) < (this.cooling.get(best) ?? 0) ? k : best), keys[0]!);
    return soonest;
  }
  /** How long a key that hit a rate limit stays out of rotation, when the provider does not say. */
  static COOLDOWN_MS = 60_000;
  /** The earliest time the next call may start. */
  private nextCallAt = 0;
  /** How long the provider asked us to wait after a refusal, in ms, so the retry honours it. */
  private restMs = 0;

  /**
   * Wait before the next call. A free tier limits input tokens per minute as well as requests per
   * minute, so a run that fires eighteen prompts back to back can be refused from its second call.
   * A run that takes a little longer and completes beats one that fails fast.
   */
  private async pace() {
    const wait = this.nextCallAt - Date.now();
    if (wait > 0) await this.sleep(wait);
    this.nextCallAt = Date.now() + (this.cfg.paceMs ?? 0);
  }

  /** How long the provider asked us to wait, from the body or the Retry-After header. */
  private restUntil(body: string, headers?: Headers): number | null {
    const fromHeader = Number(headers?.get("retry-after") ?? NaN);
    if (Number.isFinite(fromHeader) && fromHeader > 0) return Math.min(300, fromHeader);
    const match = body.match(/"retryDelay"\s*:\s*"(\d+(?:\.\d+)?)s"/) ?? body.match(/quota_reset["'\s:]+"?(\d+)s/);
    const seconds = match ? Math.ceil(Number(match[1])) : NaN;
    return Number.isFinite(seconds) && seconds > 0 ? Math.min(300, seconds) : null;
  }

  async complete(messages: LlmMessage[]) {
    const retries = this.cfg.retries ?? 2;
    const timeoutMs = this.cfg.timeoutMs ?? 30_000;
    const url = `${this.cfg.baseUrl.replace(/\/$/, "")}/chat/completions`;
    let err: unknown;
    for (let attempt = 0; attempt <= retries; attempt++) {
      const started = Date.now();
      await this.pace();
      const key = this.pickKey();
      try {
        const res = await this.fetchFn(url, {
          method: "POST",
          headers: { "content-type": "application/json", authorization: `Bearer ${key}` },
          body: JSON.stringify({ model: this.cfg.model, messages, temperature: 0.4 }),
          signal: AbortSignal.timeout(timeoutMs),
        });
        if (!res.ok) {
          const retryable = res.status === 429 || res.status >= 500;
          // 429 is the provider refusing for now, not a defect in the app; say so where the user reads it.
          // Keep the provider's own reason, redacted: it names the quota that was hit, which the status does not.
          const body = await res.text().catch(() => "");
          const rest = this.restUntil(body, res.headers);
          if (res.status === 429) {
            this.cooling.set(key, Date.now() + (rest ?? OpenAICompatibleProvider.COOLDOWN_MS / 1000) * 1000);
            // Hold every key back for as long as the provider asked, not a guess.
            if (rest) { this.nextCallAt = Date.now() + rest * 1000; this.restMs = rest * 1000; }
          }
          const detail = redactDetail(body, key);
          const base = res.status === 429 ? `LLM request failed: 429 (provider rate limit)` : `LLM request failed: ${res.status}`;
          throw Object.assign(new Error(detail ? `${base}: ${detail}` : base), { retryable, status: res.status });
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
        const retryable = (e as { retryable?: boolean }).retryable ?? !(e instanceof Error && e.message.startsWith("LLM request failed: 4"));
        if (attempt >= retries || !retryable) break;
        // Wait as long as the provider asked when it said so; otherwise 1s, 4s, 16s.
        const wait = this.restMs || 1000 * 4 ** attempt;
        this.restMs = 0;
        await this.sleep(wait);
      }
    }
    this.onUsage?.({
      at: new Date().toISOString(), model: this.cfg.model,
      promptTokens: null, completionTokens: null,
      latencyMs: 0, ok: false, error: (err as Error).message.slice(0, 300),
    });
    throw err;
  }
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
