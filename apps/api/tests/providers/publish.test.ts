import request from "supertest";
import { describe, expect, it } from "vitest";
import { createApp } from "../../src/app.js";
import { MockImageProvider } from "../../src/providers/images.js";
import { MockProvider } from "../../src/providers/llm.js";
import { MetaPublisher, publishersFromEnv, type Publisher } from "../../src/providers/publishers.js";
import { InlineQueue } from "../../src/jobs/post-queue.js";
import { MemoryStore } from "../../src/storage/index.js";

const cfg = { port: 0, jwtSecret: "test-secret-test-secret" };
const strat = { positioning: "p", pillars: [{ name: "Tips", description: "d" }], channels: ["instagram", "facebook"], postsPerWeek: 3, kpis: ["reach"] };
const content = { headline: "Hello", body: "Body", hashtags: ["#a"], imagePrompt: "a cup" };

async function setup(publishers?: Map<string, Publisher>) {
  const store = new MemoryStore();
  const app = createApp({ store, config: cfg, llm: new MockProvider(["unused"]), queue: new InlineQueue(), images: new MockImageProvider(), blobs: undefined, publishers });
  const reg = (e: string) => request(app).post("/auth/register").send({ email: e, password: "password123", name: "N" });
  const a = { authorization: `Bearer ${(await reg("a@x.com")).body.token}` };
  const b = { authorization: `Bearer ${(await reg("b@x.com")).body.token}` };
  const biz = (await request(app).post("/businesses").set(a).send({ country: "EG", description: "A neighbourhood business serving local customers.", name: "Cafe", industry: "food" })).body;
  await store.saveProfile(biz.id, { summary: "s", audience: "a", tone: ["x"], valueProps: ["v"], competitors: [], goals: ["g"], colors: [] });
  await store.saveStrategy(biz.id, strat, "approved");
  const post = await store.createPost(biz.id, "announce winter menu", "instagram");
  await store.updatePost(post.id, { status: "draft_ready", content });
  return { app, a, b, biz, store, post };
}

describe("POST /posts/:id/publish", () => {
  it("manual (no adapter): approved -> published with timestamp, no external url", async () => {
    const { app, a, post, store } = await setup();
    await request(app).post(`/posts/${post.id}/approve`).set(a);
    const r = await request(app).post(`/posts/${post.id}/publish`).set(a);
    expect(r.status).toBe(200);
    expect(r.body.status).toBe("published");
    expect(r.body.publishedAt).toBeTruthy();
    expect(r.body.externalUrl).toBeNull();
    expect((await store.getPost(post.id))!.status).toBe("published");
  });

  it("guards: owner only, must be approved first", async () => {
    const { app, a, b, post } = await setup();
    expect((await request(app).post(`/posts/${post.id}/publish`).set(b)).status).toBe(404);
    const r = await request(app).post(`/posts/${post.id}/publish`).set(a); // draft_ready, not approved
    expect(r.status).toBe(409);
    expect(r.body.error).toBe("not_publishable");
  });

  it("uses the channel adapter when configured and stores its external url", async () => {
    const fake: Publisher = { channel: "instagram", publish: async () => ({ externalUrl: "https://instagram.com/p/abc" }) };
    const { app, a, post, store } = await setup(new Map([["instagram", fake]]));
    await request(app).post(`/posts/${post.id}/approve`).set(a);
    const r = await request(app).post(`/posts/${post.id}/publish`).set(a);
    expect(r.body.externalUrl).toBe("https://instagram.com/p/abc");
    expect((await store.getPost(post.id))!.externalUrl).toBe("https://instagram.com/p/abc");
  });

  it("adapter failure: 502, post stays approved, error recorded", async () => {
    const broken: Publisher = { channel: "instagram", publish: async () => { throw new Error("meta 400: bad token"); } };
    const { app, a, post, store } = await setup(new Map([["instagram", broken]]));
    await request(app).post(`/posts/${post.id}/approve`).set(a);
    const r = await request(app).post(`/posts/${post.id}/publish`).set(a);
    expect(r.status).toBe(502);
    expect(r.body.error).toBe("publish_failed");
    const p = (await store.getPost(post.id))!;
    expect(p.status).toBe("approved");
    expect(p.error).toBe("meta 400: bad token");
  });
});

describe("MetaPublisher request shapes (no live calls)", () => {
  const auth = { accessToken: "tok", pageId: "page1" };
  it("facebook with image: multipart photo upload to /{page}/photos", async () => {
    let url = "", isForm = false;
    const p = new MetaPublisher("facebook", auth, async (u, init) => {
      url = String(u); isForm = init?.body instanceof FormData;
      return new Response(JSON.stringify({ id: "x", post_id: "page1_123" }), { status: 200 });
    });
    const r = await p.publish({ content, channel: "facebook", images: [{ id: "img-1", data: Buffer.from([1, 2]), mime: "image/png" }] });
    expect(url).toBe("https://graph.facebook.com/v21.0/page1/photos?access_token=tok");
    expect(isForm).toBe(true);
    expect(r.externalUrl).toBe("https://www.facebook.com/page1_123");
  });
  it("facebook without image: json feed post", async () => {
    let url = "", body = "";
    const p = new MetaPublisher("facebook", auth, async (u, init) => {
      url = String(u); body = String(init?.body);
      return new Response(JSON.stringify({ id: "page1_9" }), { status: 200 });
    });
    const r = await p.publish({ content, channel: "facebook", images: [] });
    expect(url).toContain("/page1/feed");
    expect(JSON.parse(body).message).toContain("Hello");
    expect(r.externalUrl).toBe("https://www.facebook.com/page1_9");
  });
  it("facebook api error surfaces the meta message", async () => {
    const p = new MetaPublisher("facebook", auth, async () => new Response(JSON.stringify({ error: { message: "bad token" } }), { status: 400 }));
    await expect(p.publish({ content, channel: "facebook", images: [] })).rejects.toThrow("meta 400: bad token");
  });
  it("instagram is explicit about the public-image-hosting requirement", async () => {
    const p = new MetaPublisher("instagram", { accessToken: "tok", igUserId: "ig1" }, async () => new Response("{}"));
    await expect(p.publish({ content, channel: "instagram", images: [] })).rejects.toThrow("approved image");
    await expect(p.publish({ content, channel: "instagram", images: [{ id: "img-1", data: Buffer.from([1]), mime: "image/png" }] })).rejects.toThrow("PUBLIC_MEDIA_BASE_URL not set");
  });
});

describe("publishersFromEnv", () => {
  it("builds adapters only from complete credentials", () => {
    expect(publishersFromEnv({}).size).toBe(0);
    expect([...(publishersFromEnv({ META_ACCESS_TOKEN: "t", META_PAGE_ID: "p" }).keys())]).toEqual(["facebook"]);
    expect([...(publishersFromEnv({ META_ACCESS_TOKEN: "t", META_IG_USER_ID: "i" }).keys())]).toEqual(["instagram"]);
  });
});
