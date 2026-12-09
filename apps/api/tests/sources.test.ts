import request from "supertest";
import { describe, expect, it, vi } from "vitest";
import { createApp } from "../src/app.js";
import { InlineQueue } from "../src/jobs/post-queue.js";
import { MockProvider } from "../src/providers/llm.js";
import { MockImageProvider } from "../src/providers/images.js";
import { MemoryStore } from "../src/storage/index.js";
import { SOURCE_CONTENT_LIMIT, TavilySourceExtractor, type SourceExtractor } from "../src/modules/posts/ai/generation/source-extractor.js";

const cfg = { port: 0, jwtSecret: "test-secret-test-secret" };
const source = {
  id: "source-1",
  url: "https://example.com/reviews",
  observedAt: "2026-12-01T00:00:00.000Z",
  observation: "Customers ask for quieter seating.",
};

async function setup(extractor: SourceExtractor) {
  const store = new MemoryStore();
  const app = createApp({ store, config: cfg, llm: new MockProvider(() => "{}"), images: new MockImageProvider(), queue: new InlineQueue(), sourceExtractor: extractor });
  const reg = await request(app).post("/auth/register").send({ email: "owner@example.com", password: "password123", name: "Owner" });
  const auth = { authorization: `Bearer ${reg.body.token}` };
  const business = (await request(app).post("/businesses").set(auth).send({ name: "Cafe", industry: "food", country: "EG", description: "A neighbourhood cafe serving local students." })).body;
  return { app, auth, business };
}

describe("saving a source", () => {
  it("reads the page and keeps its text separate from the owner's note", async () => {
    const extract = vi.fn(async () => "Page text ".repeat(1000));
    const s = await setup({ extract });
    const response = await request(s.app).post(`/businesses/${s.business.id}/sources`).set(s.auth).send(source);
    expect(response.status).toBe(201);
    expect(extract).toHaveBeenCalledWith(source.url);
    expect(response.body).toMatchObject({ ...source, origin: "manual", pageStatus: "extracted" });
    expect(response.body.pageContent).toHaveLength(SOURCE_CONTENT_LIMIT);
    expect(response.body.retrievedAt).toBeTruthy();
  });

  it("saves the typed note when the page cannot be read", async () => {
    const extract = vi.fn(async () => { throw new Error("provider down"); });
    const s = await setup({ extract });
    const response = await request(s.app).post(`/businesses/${s.business.id}/sources`).set(s.auth).send(source);
    expect(response.status).toBe(201);
    expect(extract).toHaveBeenCalledOnce();
    expect(response.body).toMatchObject({ ...source, origin: "manual", pageStatus: "unavailable" });
    expect(response.body.pageContent).toBeUndefined();
  });

  it("rejects unsafe URLs before asking the extractor", async () => {
    const extract = vi.fn(async () => "Page text");
    const s = await setup({ extract });
    for (const url of [
      "http://example.com/reviews",
      "https://user:password@example.com/reviews",
      "https://example.com:443/reviews",
      "https://example.com:8443/reviews",
      "https://localhost/reviews",
      "https://foo.internal/reviews",
      "https://127.0.0.1/reviews",
      "https://192.168.1.10/reviews",
      "https://[::1]/reviews",
    ]) {
      const response = await request(s.app).post(`/businesses/${s.business.id}/sources`).set(s.auth).send({ ...source, url });
      expect(response.status).toBe(400);
    }
    expect(extract).not.toHaveBeenCalled();
  });
});

describe("Tavily source extraction", () => {
  it("uses the extract endpoint with the documented URL list shape", async () => {
    const calls: { url: string; body: Record<string, unknown> }[] = [];
    const extractor = new TavilySourceExtractor("key", async (url, init) => {
      calls.push({ url: String(url), body: JSON.parse(String(init?.body)) });
      return new Response(JSON.stringify({ results: [{ url: source.url, raw_content: "The page's own words" }] }));
    });
    expect(await extractor.extract(source.url)).toBe("The page's own words");
    expect(calls[0]).toMatchObject({ url: "https://api.tavily.com/extract", body: { urls: [source.url] } });
  });
});
