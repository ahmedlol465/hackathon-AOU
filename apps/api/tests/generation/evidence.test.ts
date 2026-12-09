import { describe, expect, it } from "vitest";
import { evidenceCollectorFromEnv, TavilyEvidenceCollector } from "../../src/modules/posts/ai/generation/evidence.js";

describe("bounded public evidence search", () => {
  it("is opt-in and requires a small explicit domain allowlist", () => {
    expect(evidenceCollectorFromEnv({})).toBeUndefined();
    for (const domains of ["", "https://example.com", "localhost", "127.0.0.1", "foo.internal", "a.com,b.com,c.com,d.com,e.com,f.com"]) {
      expect(() => evidenceCollectorFromEnv({ TAVILY_API_KEY: "key", EVIDENCE_ALLOWED_DOMAINS: domains })).toThrow("EVIDENCE_ALLOWED_DOMAINS");
    }
    expect(evidenceCollectorFromEnv({ TAVILY_API_KEY: "key", EVIDENCE_ALLOWED_DOMAINS: "example.com" })).toBeInstanceOf(TavilyEvidenceCollector);
  });

  it("keeps only deduplicated allowed HTTPS excerpts and preserves retrieval/publication provenance", async () => {
    const calls: { url: string; body: Record<string, unknown> }[] = [];
    const collector = new TavilyEvidenceCollector("private-key", ["example.com"], async (url, init) => {
      calls.push({ url: String(url), body: JSON.parse(String(init?.body)) });
      return new Response(JSON.stringify({ results: [
        { url: "https://example.com/review#one", content: "People ask for quiet seating", published_date: "2026-11-02" },
        { url: "https://www.example.com/guide", content: "Bare www host is the same source" },
        { url: "https://uat.example.com/review", content: "Staging host must not pass" },
        { url: "https://example.com/review#two", content: "Duplicate excerpt" },
        { url: "https://badexample.com/review", content: "Should not pass domain filtering" },
        { url: "https://example.com.attacker.com/", content: "Should not pass domain filtering" },
        { url: "http://example.com/review", content: "Insecure source" },
        { url: "https://user:password@example.com/private", content: "Credential URL" },
        { url: "https://example.com:444/", content: "Nonstandard port" },
        { url: "https://example.com/short", content: "tiny" },
      ] }));
    });
    const result = await collector.collect("quiet coffee audience", []);
    expect(calls).toHaveLength(1); expect(calls[0]!.url).toBe("https://api.tavily.com/search");
    expect(calls[0]!.body).toMatchObject({ include_domains: ["example.com"], max_results: 5, include_raw_content: false });
    expect(result).toHaveLength(2);
    expect(result[0]).toMatchObject({ url: "https://example.com/review", origin: "search_excerpt", publishedAt: "2026-11-02T00:00:00.000Z" });
    expect(result[1]).toMatchObject({ url: "https://www.example.com/guide", origin: "search_excerpt" });
    expect(result[0]!.retrievedAt).toBe(result[0]!.observedAt);
    expect(await collector.collect("quiet coffee audience", result)).toEqual([]);
  });

  it("does not invent publication dates or exceed the source budget", async () => {
    let requested = 0;
    const collector = new TavilyEvidenceCollector("key", ["example.com"], async (_url, init) => {
      requested = JSON.parse(String(init!.body)).max_results;
      return new Response(JSON.stringify({ results: Array.from({ length: 10 }, (_, i) => ({ url: `https://example.com/${i}`, content: "A genuine source excerpt", published_date: "unknown" })) }));
    });
    const existing = Array.from({ length: 19 }, (_, i) => ({ id: `old-${i}`, url: `https://example.com/old-${i}`, observation: "An existing observation", observedAt: "2026-12-01T00:00:00.000Z" }));
    const result = await collector.collect("query", existing);
    expect(requested).toBe(1); expect(result).toHaveLength(1); expect(result[0]!.publishedAt).toBeUndefined();
    expect(await collector.collect("query", [...existing, ...result])).toEqual([]);
  });

  it("reports a failed provider instead of fabricating evidence", async () => {
    const collector = new TavilyEvidenceCollector("key", ["example.com"], async () => new Response("down", { status: 503 }));
    await expect(collector.collect("query", [])).rejects.toThrow("503");
  });
});
