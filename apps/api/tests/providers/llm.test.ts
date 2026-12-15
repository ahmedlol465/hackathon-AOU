import { describe, expect, it } from "vitest";
import { llmConfigFromEnv, OpenAICompatibleProvider, type UsageRecord } from "../../src/providers/llm.js";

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

  it("rotates between supplied keys and rests one that hits a rate limit", async () => {
    const used: string[] = [];
    let call = 0;
    const p = new OpenAICompatibleProvider({ baseUrl: "https://x", apiKey: "key-one,key-two", model: "m", retries: 1 }, async (_url, init) => {
      used.push(String((init as RequestInit).headers && ((init as RequestInit).headers as Record<string, string>).authorization));
      call++;
      return call === 1
        ? new Response(JSON.stringify({ error: { message: "Quota exceeded" } }), { status: 429 })
        : new Response(JSON.stringify({ choices: [{ message: { content: "ok" } }] }), { status: 200 });
    });
    expect(await p.complete([{ role: "user", content: "hi" }])).toBe("ok");
    // The key that was refused rests, so the retry and the next request both go to the other one.
    expect(used[0]).toBe("Bearer key-one");
    expect(used[1]).toBe("Bearer key-two");
    await p.complete([{ role: "user", content: "again" }]);
    expect(used[2]).toBe("Bearer key-two");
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
});
