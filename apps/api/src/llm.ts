export interface LlmMessage { role: "system" | "user" | "assistant"; content: string }

/** Provider-agnostic. Any OpenAI-compatible API (OpenRouter, Groq, Gemini free tier...) fits. */
export interface LLMProvider { complete(messages: LlmMessage[]): Promise<string> }

export interface LlmConfig { baseUrl: string; apiKey: string; model: string }

export function llmConfigFromEnv(env: NodeJS.ProcessEnv = process.env): LlmConfig | null {
  if (!env.LLM_API_KEY) return null;
  return {
    baseUrl: env.LLM_BASE_URL ?? "https://openrouter.ai/api/v1",
    apiKey: env.LLM_API_KEY,
    model: env.LLM_MODEL ?? "meta-llama/llama-3.3-70b-instruct:free",
  };
}

export class OpenAICompatibleProvider implements LLMProvider {
  constructor(private cfg: LlmConfig, private fetchFn: typeof fetch = fetch) {}
  async complete(messages: LlmMessage[]) {
    const res = await this.fetchFn(`${this.cfg.baseUrl.replace(/\/$/, "")}/chat/completions`, {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${this.cfg.apiKey}` },
      body: JSON.stringify({ model: this.cfg.model, messages, temperature: 0.4 }),
    });
    if (!res.ok) throw new Error(`LLM request failed: ${res.status}`);
    const data = (await res.json()) as { choices?: { message?: { content?: string } }[] };
    const text = data.choices?.[0]?.message?.content;
    if (!text) throw new Error("LLM returned no content");
    return text;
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
