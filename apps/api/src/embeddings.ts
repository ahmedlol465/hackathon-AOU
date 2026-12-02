/** Embedding provider abstraction. Any OpenAI-compatible /embeddings API fits. */
export interface EmbeddingProvider { embed(text: string): Promise<number[]> }

export interface EmbeddingConfig { baseUrl: string; apiKey: string; model: string }

/**
 * Embeddings are opt-in: returns null unless EMBEDDING_MODEL is set.
 * Base URL and key fall back to the LLM provider's, so one OpenRouter key serves both.
 */
export function embeddingConfigFromEnv(env: NodeJS.ProcessEnv = process.env): EmbeddingConfig | null {
  const model = env.EMBEDDING_MODEL;
  const apiKey = env.EMBEDDING_API_KEY ?? env.LLM_API_KEY;
  if (!model || !apiKey) return null;
  return { baseUrl: env.EMBEDDING_BASE_URL ?? env.LLM_BASE_URL ?? "https://openrouter.ai/api/v1", apiKey, model };
}

export class OpenAIEmbeddingProvider implements EmbeddingProvider {
  constructor(private cfg: EmbeddingConfig, private fetchFn: typeof fetch = fetch) {}
  async embed(text: string): Promise<number[]> {
    const res = await this.fetchFn(`${this.cfg.baseUrl.replace(/\/$/, "")}/embeddings`, {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${this.cfg.apiKey}` },
      body: JSON.stringify({ model: this.cfg.model, input: text.slice(0, 8000) }),
      signal: AbortSignal.timeout(30_000),
    });
    if (!res.ok) throw new Error(`embedding request failed: ${res.status}`);
    const data = (await res.json()) as { data?: { embedding?: number[] }[] };
    const vec = data.data?.[0]?.embedding;
    if (!vec?.length) throw new Error("embedding API returned no vector");
    return vec;
  }
}

export function cosineSimilarity(a: number[], b: number[]): number {
  let dot = 0, na = 0, nb = 0;
  for (let i = 0; i < Math.min(a.length, b.length); i++) {
    dot += a[i]! * b[i]!;
    na += a[i]! ** 2;
    nb += b[i]! ** 2;
  }
  return na && nb ? dot / (Math.sqrt(na) * Math.sqrt(nb)) : 0;
}

/** Test double: deterministic 8-d vector from the text, records calls. */
export class MockEmbeddingProvider implements EmbeddingProvider {
  calls: string[] = [];
  constructor(private fail = false) {}
  async embed(text: string) {
    this.calls.push(text);
    if (this.fail) throw new Error("embedding provider down");
    let h = 0;
    for (const c of text) h = (h * 31 + c.charCodeAt(0)) >>> 0;
    return Array.from({ length: 8 }, (_, i) => Math.sin(h + i));
  }
}
