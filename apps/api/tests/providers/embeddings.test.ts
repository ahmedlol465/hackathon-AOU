import request from "supertest";
import { postReply } from "../support/post-replies.js";
import { describe, expect, it } from "vitest";
import { createApp } from "../../src/app.js";
import { cosineSimilarity, embeddingConfigFromEnv, MockEmbeddingProvider, OpenAIEmbeddingProvider } from "../../src/providers/embeddings.js";
import { MockImageProvider } from "../../src/providers/images.js";
import { MockProvider, type LlmMessage } from "../../src/providers/llm.js";
import { makePostHandler } from "../../src/modules/posts/ai/handler.js";
import { InlineQueue } from "../../src/jobs/post-queue.js";
import { MemoryStore } from "../../src/storage/index.js";

describe("cosineSimilarity", () => {
  it("1 for identical, 0 for orthogonal, between -1 and 1 for opposite", () => {
    expect(cosineSimilarity([1, 2, 3], [1, 2, 3])).toBeCloseTo(1);
    expect(cosineSimilarity([1, 0], [0, 1])).toBeCloseTo(0);
    expect(cosineSimilarity([1, 0], [-1, 0])).toBeCloseTo(-1);
    expect(cosineSimilarity([], [1])).toBe(0);
  });
});

describe("OpenAIEmbeddingProvider", () => {
  const cfg = { baseUrl: "https://llm.example/v1", apiKey: "k", model: "em" };
  it("parses the first embedding and truncates long input", async () => {
    let body = "";
    const p = new OpenAIEmbeddingProvider(cfg, async (_u, init) => {
      body = String(init?.body);
      return new Response(JSON.stringify({ data: [{ embedding: [0.1, 0.2] }] }), { status: 200 });
    });
    expect(await p.embed("x".repeat(9000))).toEqual([0.1, 0.2]);
    expect(JSON.parse(body).input).toHaveLength(8000);
    expect(JSON.parse(body).model).toBe("em");
  });
  it("throws on http error and on a missing vector", async () => {
    const down = new OpenAIEmbeddingProvider(cfg, async () => new Response("no", { status: 500 }));
    await expect(down.embed("x")).rejects.toThrow("embedding request failed: 500");
    const empty = new OpenAIEmbeddingProvider(cfg, async () => new Response(JSON.stringify({ data: [] }), { status: 200 }));
    await expect(empty.embed("x")).rejects.toThrow("no vector");
  });
});

describe("embeddingConfigFromEnv", () => {
  it("is opt-in via EMBEDDING_MODEL and reuses the LLM key/base by default", () => {
    expect(embeddingConfigFromEnv({})).toBeNull();
    expect(embeddingConfigFromEnv({ LLM_API_KEY: "k" })).toBeNull(); // model required
    expect(embeddingConfigFromEnv({ EMBEDDING_MODEL: "m", LLM_API_KEY: "k", LLM_BASE_URL: "https://b.example" })).toEqual(
      { baseUrl: "https://b.example", apiKey: "k", model: "m" });
    expect(embeddingConfigFromEnv({ EMBEDDING_MODEL: "m", EMBEDDING_API_KEY: "ek", EMBEDDING_BASE_URL: "https://e.example" })).toEqual(
      { baseUrl: "https://e.example", apiKey: "ek", model: "m" });
  });
});

describe("post pipeline embedding", () => {
  const cfg2 = { port: 0, jwtSecret: "test-secret-test-secret" };
  const strat = { positioning: "p", pillars: [{ name: "Tips", description: "d" }], channels: ["instagram"], postsPerWeek: 3, kpis: ["reach"] };
  const content = { headline: "Hello", body: "Body", hashtags: ["#a"], imagePrompt: "a cup" };
  const good = (m: LlmMessage[]) => postReply(m, content);
  async function setup(failEmbedder = false) {
    const store = new MemoryStore();
    const queue = new InlineQueue();
    const embedder = new MockEmbeddingProvider(failEmbedder);
    queue.setHandler(makePostHandler(store, new MockProvider(good), embedder));
    const app = createApp({ store, config: cfg2, llm: new MockProvider(good), queue, images: new MockImageProvider() });
    const a = { authorization: `Bearer ${(await request(app).post("/auth/register").send({ email: "a@x.com", password: "password123", name: "N" })).body.token}` };
    const biz = (await request(app).post("/businesses").set(a).send({ country: "EG", description: "A neighbourhood business serving local customers.", name: "Cafe", industry: "food" })).body;
    await store.saveProfile(biz.id, { summary: "s", audience: "a", tone: ["x"], valueProps: ["v"], competitors: [], goals: ["g"], colors: [] });
    await store.saveStrategy(biz.id, strat, "approved");
    return { app, a, biz, queue, store, embedder };
  }
  it("stores an embedding for the finished post; similar search finds it", async () => {
    const { app, a, biz, queue, store, embedder } = await setup();
    const post = (await request(app).post(`/businesses/${biz.id}/posts`).set(a).send({ request: "announce winter menu" })).body;
    await queue.drain();
    // one lookup embed for the similarity check, one stored embed for the finished post
    expect(embedder.calls).toEqual(["announce winter menu", "announce winter menu\nHello"]);
    const vec = await embedder.embed("announce winter menu\nHello");
    const hits = await store.similarEmbeddings(biz.id, vec);
    expect(hits).toHaveLength(1);
    expect(hits[0]).toMatchObject({ kind: "post", refId: post.id });
    expect(hits[0]!.similarity).toBeCloseTo(1);
  });
  it("a failing embedder never fails the post", async () => {
    const { app, a, biz, queue, store } = await setup(true);
    const post = (await request(app).post(`/businesses/${biz.id}/posts`).set(a).send({ request: "announce winter menu" })).body;
    await queue.drain();
    expect((await store.getPost(post.id))!.status).toBe("draft_ready");
    expect(await store.similarEmbeddings(biz.id, [1, 2, 3])).toEqual([]);
  });
});
