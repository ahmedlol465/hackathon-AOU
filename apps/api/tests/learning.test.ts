import request from "supertest";
import { postReply } from "./support/post-replies.js";
import { describe, expect, it } from "vitest";
import { createApp } from "../src/app.js";
import { MockEmbeddingProvider } from "../src/providers/embeddings.js";
import { MockImageProvider } from "../src/providers/images.js";
import { MockProvider, type LlmMessage } from "../src/providers/llm.js";
import { makePostHandler } from "../src/modules/posts/ai/handler.js";
import { InlineQueue } from "../src/jobs/post-queue.js";
import { MemoryStore } from "../src/storage/index.js";

const cfg = { port: 0, jwtSecret: "test-secret-test-secret" };
const strat = { positioning: "p", pillars: [{ name: "Tips", description: "d" }], channels: ["instagram"], postsPerWeek: 3, kpis: ["reach"] };
const content = { headline: "Hello", body: "Body", hashtags: ["#a"], imagePrompt: "a cup" };
const good = (m: LlmMessage[]) => postReply(m, content);

async function setup() {
  const store = new MemoryStore();
  const llm = new MockProvider(good);
  const queue = new InlineQueue();
  const embedder = new MockEmbeddingProvider();
  queue.setHandler(makePostHandler(store, llm, embedder));
  const app = createApp({ store, config: cfg, llm, queue, images: new MockImageProvider() });
  const reg = (e: string) => request(app).post("/auth/register").send({ email: e, password: "password123", name: "N" });
  const a = { authorization: `Bearer ${(await reg("a@x.com")).body.token}` };
  const b = { authorization: `Bearer ${(await reg("b@x.com")).body.token}` };
  const biz = (await request(app).post("/businesses").set(a).send({ country: "EG", description: "A neighbourhood business serving local customers.", name: "Cafe", industry: "food" })).body;
  await store.saveProfile(biz.id, { summary: "s", audience: "a", tone: ["x"], valueProps: ["v"], competitors: [], goals: ["g"], colors: [] });
  await store.saveStrategy(biz.id, strat, "approved");
  return { app, a, b, biz, store, llm, queue, embedder };
}

async function publishedPost(store: MemoryStore, bizId: string, requestText: string) {
  const post = await store.createPost(bizId, requestText, "instagram");
  await store.updatePost(post.id, { status: "published", content, publishedAt: new Date().toISOString() });
  return post;
}

describe("post metrics", () => {
  it("upserts metrics for a published post; guards owner, status, input", async () => {
    const { app, a, b, biz, store } = await setup();
    const post = await publishedPost(store, biz.id, "winter menu");
    expect((await request(app).put(`/posts/${post.id}/metrics`).set(b).send({})).status).toBe(404);
    const draft = await store.createPost(biz.id, "draft one", null);
    expect((await request(app).put(`/posts/${draft.id}/metrics`).set(a).send({})).status).toBe(409);
    expect((await request(app).put(`/posts/${post.id}/metrics`).set(a).send({ reach: -1 })).status).toBe(400);
    const r = await request(app).put(`/posts/${post.id}/metrics`).set(a).send({ reach: 1200, likes: 90, comments: 12, shares: 5, notes: "Reels outperformed" });
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ postId: post.id, reach: 1200, likes: 90, comments: 12, shares: 5, notes: "Reels outperformed" });
    await request(app).put(`/posts/${post.id}/metrics`).set(a).send({ reach: 1500, likes: 100, comments: 12, shares: 5 });
    expect((await request(app).get(`/posts/${post.id}/metrics`).set(a)).body.reach).toBe(1500); // upsert
    expect((await request(app).get(`/posts/${draft.id}/metrics`).set(a)).status).toBe(404);
  });

  it("insights ranks by engagement, published only, owner only", async () => {
    const { app, a, b, biz, store } = await setup();
    const low = await publishedPost(store, biz.id, "ok post");
    const high = await publishedPost(store, biz.id, "great post");
    const draft = await store.createPost(biz.id, "unpublished", null);
    await store.saveMetrics(low.id, biz.id, { reach: 100, likes: 5, comments: 0, shares: 0 });
    await store.saveMetrics(high.id, biz.id, { reach: 100, likes: 5, comments: 0, shares: 3 });
    await store.saveMetrics(draft.id, biz.id, { reach: 9999, likes: 999, comments: 0, shares: 0 }); // not published: excluded
    expect((await request(app).get(`/businesses/${biz.id}/insights`).set(b)).status).toBe(404);
    const r = await request(app).get(`/businesses/${biz.id}/insights`).set(a);
    expect(r.status).toBe(200);
    expect(r.body.measuredPosts).toBe(2);
    expect(r.body.topPosts.map((t: { postId: string }) => t.postId)).toEqual([high.id, low.id]);
  });
});

describe("learning context in post generation", () => {
  it("injects past performance and similar past topics into the research prompt", async () => {
    const { app, a, biz, store, llm, queue, embedder } = await setup();
    const old = await publishedPost(store, biz.id, "announce winter menu");
    await store.saveMetrics(old.id, biz.id, { reach: 2000, likes: 150, comments: 20, shares: 9 });
    // make the old post findable by similarity: store the same embedding the mock will produce
    await store.saveEmbedding(biz.id, "post", old.id, await embedder.embed("announce winter menu\nHello"));
    const r = await request(app).post(`/businesses/${biz.id}/posts`).set(a).send({ request: "announce winter menu" });
    expect(r.status).toBe(202);
    await queue.drain();
    const researchPrompt = llm.calls[0]![1]!.content;
    expect(researchPrompt).toContain("Past top posts");
    expect(researchPrompt).toContain("reach 2000");
    expect(researchPrompt).toContain("do not repeat");
    expect(researchPrompt).toContain('"announce winter menu"');
    expect((await store.getPost(r.body.id))!.status).toBe("draft_ready");
  });

  it("works with no history (no learning lines added)", async () => {
    const { app, a, biz, llm, queue } = await setup();
    const r = await request(app).post(`/businesses/${biz.id}/posts`).set(a).send({ request: "fresh topic" });
    await queue.drain();
    expect(llm.calls[0]![1]!.content).not.toContain("Past top posts");
    expect((await request(app).get(`/posts/${r.body.id}`).set(a)).body.status).toBe("draft_ready");
  });
});
