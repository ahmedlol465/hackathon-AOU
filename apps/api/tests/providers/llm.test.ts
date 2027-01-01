import { describe, expect, it, vi } from "vitest";
import { llmConfigFromEnv, llmConfigsFromEnv, llmProviderFromEnv, LLMProviderError, OpenAICompatibleProvider, RoutedLLMProvider, type UsageRecord } from "../../src/providers/llm.js";

const cfg = { baseUrl: "https://llm.example/v1/", apiKey: "k", model: "m1", timeoutMs: 50, retries: 2 };
const msgs = [{ role: "user" as const, content: "hi" }];
const noSleep = () => Promise.resolve();
const okRes = (text: string, usage?: { prompt_tokens: number; completion_tokens: number }) =>
  new Response(JSON.stringify({ choices: [{ message: { content: text } }], usage }), { status: 200 });

describe("OpenAICompatibleProvider", () => {
  it("returns content and reports usage with token counts", async () => {
    const p = new OpenAICompatibleProvider(cfg, async () => okRes("hello", { prompt_tokens: 11, completion_tokens: 7 }), noSleep);
    const seen: UsageRecord[] = [];
    p.onUsage = (r) => seen.push(r);
    expect(await p.complete(msgs)).toBe("hello");
    expect(seen).toHaveLength(1);
    expect(seen[0]).toMatchObject({ model: "m1", promptTokens: 11, completionTokens: 7, ok: true, error: null });
  });

  it("retries 429/5xx and network errors with backoff, then succeeds", async () => {
    let calls = 0;
    const p = new OpenAICompatibleProvider(cfg, async () => {
      calls++;
      if (calls === 1) return new Response("busy", { status: 429 });
      if (calls === 2) throw new Error("socket reset");
      return okRes("recovered");
    }, noSleep);
    expect(await p.complete(msgs)).toBe("recovered");
    expect(calls).toBe(3);
  });

  it("does not retry a plain 4xx", async () => {
    let calls = 0;
    const p = new OpenAICompatibleProvider(cfg, async () => { calls++; return new Response("bad", { status: 400 }); }, noSleep);
    await expect(p.complete(msgs)).rejects.toThrow("LLM request failed: 400");
    expect(calls).toBe(1);
  });

  it("gives up after the retry budget and records a failed usage record", async () => {
    let calls = 0;
    const p = new OpenAICompatibleProvider(cfg, async () => { calls++; return new Response("down", { status: 503 }); }, noSleep);
    const seen: UsageRecord[] = [];
    p.onUsage = (r) => seen.push(r);
    await expect(p.complete(msgs)).rejects.toThrow("LLM request failed: 503");
    expect(calls).toBe(3); // 1 + 2 retries
    expect(seen).toHaveLength(1);
    expect(seen[0]!.error).toContain("LLM request failed: 503");
  });

  it("times out a hung request", async () => {
    const p = new OpenAICompatibleProvider({ ...cfg, retries: 0 }, (_url, init) =>
      new Promise<Response>((_res, rej) => init?.signal?.addEventListener("abort", () => rej(new Error("aborted")))), noSleep);
    await expect(p.complete(msgs)).rejects.toThrow();
  });

  it("llmConfigFromEnv: defaults OpenRouter free model, timeout and retries configurable", () => {
    expect(llmConfigFromEnv({})).toBeNull();
    const c = llmConfigFromEnv({ LLM_API_KEY: "k" })!;
    expect(c.baseUrl).toBe("https://openrouter.ai/api/v1");
    expect(c.model).toBe("baidu/ernie-5.5-flash-preview:free");
    expect(c.timeoutMs).toBe(30_000);
    expect(c.retries).toBe(3);
    const c2 = llmConfigFromEnv({ LLM_API_KEY: "k", LLM_TIMEOUT_MS: "5000", LLM_RETRIES: "0", LLM_MODEL: "x" })!;
    expect(c2).toMatchObject({ timeoutMs: 5000, retries: 0, model: "x" });
  });

  it("keeps the provider's own reason for a refusal, and never the key", async () => {
    const body = JSON.stringify({ error: { code: 429, status: "RESOURCE_EXHAUSTED", message: "Quota exceeded for quota metric 'generate_content_free_tier_requests'", details: [{ metadata: { quota_limit_value: "15", quota_reset: "60s" } }] } });
    const p = new OpenAICompatibleProvider({ baseUrl: "https://x", apiKey: "secret-key-value", model: "m", retries: 0 }, async () => new Response(body, { status: 429 }));
    const error = await p.complete([{ role: "user", content: "hi" }]).then(() => null, (e: Error & { retryable?: boolean }) => e);
    expect(error?.message).toContain("429 (provider rate limit)");
    expect(error?.message).toContain("generate_content_free_tier_requests");
    expect(error?.message).toContain("60s");
    expect(error?.message).not.toContain("secret-key-value");
    expect(error?.retryable).toBe(true);
  });

  it("answers a rate limit by waiting, never by changing to another key", async () => {
    const used: string[] = [];
    let call = 0;
    const p = new OpenAICompatibleProvider({ baseUrl: "https://x", apiKey: "key-one,key-two", model: "m", retries: 1 }, async (_url, init) => {
      used.push(String(((init as RequestInit).headers as Record<string, string>).authorization));
      call++;
      return call === 1
        ? new Response(JSON.stringify({ error: { message: "Quota exceeded", details: [{ retryDelay: "1s" }] } }), { status: 429 })
        : new Response(JSON.stringify({ choices: [{ message: { content: "ok" } }] }), { status: 200 });
    }, async () => undefined);
    expect(await p.complete([{ role: "user", content: "hi" }])).toBe("ok");
    await p.complete([{ role: "user", content: "again" }]);
    // A quota is per project, not per key: the same key is used throughout, and the second is never touched.
    expect(new Set(used)).toEqual(new Set(["Bearer key-one"]));
  });

  it("keeps a gap between calls so one run cannot spend a free tier's minute at once", async () => {
    const sleeps: number[] = [];
    const p = new OpenAICompatibleProvider({ baseUrl: "https://x", apiKey: "k", model: "m", paceMs: 1500 },
      async () => new Response(JSON.stringify({ choices: [{ message: { content: "ok" } }] }), { status: 200 }),
      async (ms) => { sleeps.push(ms); });
    await p.complete([{ role: "user", content: "one" }]);
    expect(sleeps).toEqual([]); // the first call has nothing to wait behind
    await p.complete([{ role: "user", content: "two" }]);
    expect(sleeps).toHaveLength(1);
    expect(sleeps[0]!).toBeGreaterThan(1000);
    expect(sleeps[0]!).toBeLessThanOrEqual(1500);
  });

  it("waits as long as the provider asks after a refusal, not a fixed backoff", async () => {
    const sleeps: number[] = [];
    let call = 0;
    const p = new OpenAICompatibleProvider({ baseUrl: "https://x", apiKey: "k", model: "m", retries: 1 },
      async () => {
        call++;
        return call === 1
          ? new Response(JSON.stringify({ error: { message: "Quota exceeded", details: [{ retryDelay: "7s" }] } }), { status: 429 })
          : new Response(JSON.stringify({ choices: [{ message: { content: "ok" } }] }), { status: 200 });
      },
      async (ms) => { sleeps.push(ms); });
    expect(await p.complete([{ role: "user", content: "hi" }])).toBe("ok");
    expect(sleeps.some((ms) => ms >= 6900 && ms <= 7100)).toBe(true);
  });

  it("accepts empty route JSON and a single route while keeping the legacy key fallback", () => {
    expect(llmConfigsFromEnv({ LLM_PROVIDERS_JSON: "", LLM_API_KEY: "legacy" })).toMatchObject([{ id: "legacy", apiKey: "legacy" }]);
    expect(llmConfigsFromEnv({ LLM_PROVIDERS_JSON: "[]", LLM_API_KEY: "legacy" })).toMatchObject([{ id: "legacy", apiKey: "legacy" }]);
    const one = llmConfigsFromEnv({ LLM_PROVIDERS_JSON: JSON.stringify({ id: "one", model: "m1", apiKey: "k1", baseUrl: "https://one.example/v1" }) });
    expect(one).toHaveLength(1);
    expect(one![0]).toMatchObject({ id: "one", adapter: "openai-compatible", model: "m1", apiKey: "k1" });
    expect(llmProviderFromEnv({ LLM_PROVIDERS_JSON: JSON.stringify({ id: "one", model: "m1", apiKey: "k1" }) })).toBeInstanceOf(RoutedLLMProvider);
    expect(llmConfigFromEnv({ LLM_PROVIDERS_JSON: JSON.stringify([{ id: "one", model: "m1", apiKey: "k1" }]) })?.apiKey).toBe("k1");
  });

  it("parks a route for 24 hours when a 429 has no usable reset metadata", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const pool = new RoutedLLMProvider([{
      id: "one",
      provider: { complete: async () => { throw new LLMProviderError("rate limited", 429); } },
    }]);
    const error = await pool.complete(msgs).then(() => null, (e: Error & { retryAfterMs?: number; routes?: { id: string; status: string; retryAt: string | null }[] }) => e);
    expect(error?.retryAfterMs).toBeGreaterThan(24 * 60 * 60 * 1000 - 1_000);
    expect(error?.routes).toMatchObject([{ id: "one", status: "parked" }]);
    expect(error?.routes?.[0]?.retryAt).toBeTruthy();
    expect(error?.message).toContain("one parked until");
    expect(warn).toHaveBeenCalledWith(expect.stringContaining("24-hour fallback"));
    warn.mockRestore();
  });

  it("rotates to the next healthy provider immediately after a route returns 429", async () => {
    const used: string[] = [];
    const first = new OpenAICompatibleProvider({ baseUrl: "https://one.example/v1", apiKey: "secret-one", model: "m1", failFastOn429: true }, async (_url, init) => {
      used.push(String((init?.headers as Record<string, string>).authorization));
      return new Response("busy", { status: 429, headers: { "retry-after": "60" } });
    });
    const second = new OpenAICompatibleProvider({ baseUrl: "https://two.example/v1", apiKey: "secret-two", model: "m2", failFastOn429: true }, async (_url, init) => {
      used.push(String((init?.headers as Record<string, string>).authorization));
      return okRes("recovered");
    });
    const pool = new RoutedLLMProvider([{ id: "one", provider: first }, { id: "two", provider: second }]);
    expect(await pool.complete(msgs)).toBe("recovered");
    expect(used).toEqual(["Bearer secret-one", "Bearer secret-two"]);
  });

  it("defers when every route returns 429 and never includes a configured key in the error", async () => {
    const route = (id: string, key: string, seconds: number) => ({
      id,
      provider: new OpenAICompatibleProvider({ baseUrl: `https://${id}.example/v1`, apiKey: key, model: "m", failFastOn429: true }, async () =>
        new Response(JSON.stringify({ error: { message: "Quota exceeded", details: [{ retryDelay: `${seconds}s` }] } }), { status: 429 })),
    });
    const pool = new RoutedLLMProvider([route("one", "hidden-one", 60), route("two", "hidden-two", 120)]);
    const error = await pool.complete(msgs).then(() => null, (e: Error & { status?: number; retryAfterMs?: number; retryable?: boolean }) => e);
    expect(error).toBeInstanceOf(LLMProviderError);
    expect(error).toMatchObject({ status: 429, retryable: true });
    // The delay is measured from a clock delta, so it lands a millisecond or
    // two short of the round number. A one-second tolerance still catches a
    // value that is wrong by any meaningful amount.
    expect(error?.retryAfterMs).toBeGreaterThanOrEqual(59_000);
    expect(error?.retryAfterMs).toBeLessThanOrEqual(60_000);
    expect(error?.message).toContain("All configured LLM routes are rate-limited");
    expect(error?.message).not.toContain("hidden-one");
    expect(error?.message).not.toContain("hidden-two");
  });
});

it("fails over after a non-JSON provider envelope and logs only its route and error category", async () => {
  const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
  let malformedCalls = 0;
  let healthyCalls = 0;
  const pool = new RoutedLLMProvider([
    {
      id: "malformed-route",
      provider: new OpenAICompatibleProvider({ ...cfg, failFastOnInvalidResponse: true }, async () => {
        malformedCalls++;
        return new Response("plain text response", { status: 200 });
      }, noSleep),
    },
    {
      id: "healthy-route",
      provider: new OpenAICompatibleProvider({ ...cfg, failFastOnInvalidResponse: true }, async () => {
        healthyCalls++;
        return okRes("recovered");
      }, noSleep),
    },
  ]);
  try {
    expect(await pool.complete(msgs)).toBe("recovered");
    expect(malformedCalls).toBe(1);
    expect(healthyCalls).toBe(1);
    expect(warn).toHaveBeenCalledWith("LLM route failed: malformed-route (invalid_json_response)");
    expect(warn.mock.calls).toHaveLength(1);
    expect(warn.mock.calls.flat().join(" ")).not.toContain("plain text response");
  } finally {
    warn.mockRestore();
  }
});

const emptyContentResponses: [string, unknown][] = [
  ["missing", {}],
  ["null", { content: null }],
  ["empty", { content: "" }],
  ["whitespace-only", { content: " \n " }],
];

it.each(emptyContentResponses)("fails over after %s model content and logs the route/category", async (_shape, message) => {
  const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
  let emptyCalls = 0;
  let healthyCalls = 0;
  const sentMessages: unknown[][] = [];
  const pool = new RoutedLLMProvider([
    {
      id: "empty-route",
      provider: new OpenAICompatibleProvider({ ...cfg, failFastOnInvalidResponse: true }, async (_url, init) => {
        emptyCalls++;
        sentMessages.push((JSON.parse(String(init?.body)) as { messages: unknown[] }).messages);
        return new Response(JSON.stringify({ choices: [{ message }] }), { status: 200 });
      }, noSleep),
    },
    {
      id: "healthy-route",
      provider: new OpenAICompatibleProvider({ ...cfg, failFastOnInvalidResponse: true }, async (_url, init) => {
        healthyCalls++;
        sentMessages.push((JSON.parse(String(init?.body)) as { messages: unknown[] }).messages);
        return okRes("recovered");
      }, noSleep),
    },
  ]);
  try {
    expect(await pool.complete(msgs)).toBe("recovered");
    expect(emptyCalls).toBe(1);
    expect(healthyCalls).toBe(1);
    expect(sentMessages).toEqual([msgs, msgs]);
    expect(warn).toHaveBeenCalledWith("LLM route failed: empty-route (empty_content)");
    expect(warn.mock.calls).toHaveLength(1);
  } finally {
    warn.mockRestore();
  }
});

it("fails over after a timed-out aborted operation and logs only route/category", async () => {
  const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
  const timeout = Object.assign(new Error("The operation was aborted due to timeout"), { name: "AbortError" });
  let healthyCalls = 0;
  const pool = new RoutedLLMProvider([
    { id: "slow-route", provider: { complete: async () => { throw timeout; } } },
    { id: "healthy-route", provider: { complete: async () => { healthyCalls++; return "recovered"; } } },
  ]);
  try {
    expect(await pool.complete(msgs)).toBe("recovered");
    expect(healthyCalls).toBe(1);
    expect(warn).toHaveBeenCalledWith("LLM route failed: slow-route (timeout)");
    expect(warn.mock.calls.flat().join(" ")).not.toContain("The operation was aborted");
  } finally {
    warn.mockRestore();
  }
});

it("fails over after a non-429 provider error and logs its status category", async () => {
  const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
  const privateDetail = "provider-account detail";
  let healthyCalls = 0;
  const pool = new RoutedLLMProvider([
    { id: "bad-route", provider: { complete: async () => { throw new LLMProviderError(`LLM request failed: 503: ${privateDetail}`, 503); } } },
    { id: "healthy-route", provider: { complete: async () => { healthyCalls++; return "recovered"; } } },
  ]);
  try {
    expect(await pool.complete(msgs)).toBe("recovered");
    expect(healthyCalls).toBe(1);
    expect(warn).toHaveBeenCalledWith("LLM route failed: bad-route (http_5xx)");
    expect(warn.mock.calls.flat().join(" ")).not.toContain(privateDetail);
  } finally {
    warn.mockRestore();
  }
});

it("fails over after a non-429 client error too", async () => {
  const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
  let healthyCalls = 0;
  const pool = new RoutedLLMProvider([
    { id: "unauthorized-route", provider: { complete: async () => { throw new LLMProviderError("LLM request failed: 401: private detail", 401); } } },
    { id: "healthy-route", provider: { complete: async () => { healthyCalls++; return "recovered"; } } },
  ]);
  try {
    expect(await pool.complete(msgs)).toBe("recovered");
    expect(healthyCalls).toBe(1);
    expect(warn).toHaveBeenCalledWith("LLM route failed: unauthorized-route (http_4xx)");
    expect(warn.mock.calls.flat().join(" ")).not.toContain("private detail");
  } finally {
    warn.mockRestore();
  }
});

it("fails over after a network error and logs only route/category", async () => {
  const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
  let healthyCalls = 0;
  const pool = new RoutedLLMProvider([
    { id: "network-route", provider: { complete: async () => { throw new TypeError("private socket detail"); } } },
    { id: "healthy-route", provider: { complete: async () => { healthyCalls++; return "recovered"; } } },
  ]);
  try {
    expect(await pool.complete(msgs)).toBe("recovered");
    expect(healthyCalls).toBe(1);
    expect(warn).toHaveBeenCalledWith("LLM route failed: network-route (network_error)");
    expect(warn.mock.calls.flat().join(" ")).not.toContain("private socket detail");
  } finally {
    warn.mockRestore();
  }
});

it("does not turn a mixed non-429 and 429 failure into a queue deferral", async () => {
  const serverError = new LLMProviderError("upstream unavailable", 503);
  const pool = new RoutedLLMProvider([
    { id: "server-error-route", provider: { complete: async () => { throw serverError; } } },
    { id: "rate-limited-route", provider: { complete: async () => { throw new LLMProviderError("rate limited", 429, 60_000); } } },
  ]);
  const error = await pool.complete(msgs).then(() => null, (caught: Error & { status?: number }) => caught);
  expect(error).toBe(serverError);
  expect(error?.status).toBe(503);
  expect(error?.message).not.toContain("All configured LLM routes are rate-limited");
});
