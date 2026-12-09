import request from "supertest";
import { describe, expect, it } from "vitest";
import { createApp } from "../../src/app.js";
import { brandImagePrompt, ImageProviderError, MockImageProvider, type ImageProvider } from "../../src/providers/images.js";
import { MockProvider } from "../../src/providers/llm.js";
import { InlineQueue } from "../../src/jobs/post-queue.js";
import { MemoryStore } from "../../src/storage/index.js";

const cfg = { port: 0, jwtSecret: "test-secret-test-secret" };
const profile = { summary: "s", audience: "a", tone: ["warm", "cozy"], valueProps: ["v"], competitors: [], goals: ["g"], colors: ["#aa5500", "cream"] };

async function setup(images: ImageProvider | boolean = false) {
  const store = new MemoryStore();
  const provider = typeof images === "boolean" ? new MockImageProvider(images) : images;
  const app = createApp({ store, config: cfg, llm: new MockProvider(["x"]), queue: new InlineQueue(), images: provider });
  const reg = (e: string) => request(app).post("/auth/register").send({ email: e, password: "password123", name: "N" });
  const a = { authorization: `Bearer ${(await reg("a@x.com")).body.token}` };
  const b = { authorization: `Bearer ${(await reg("b@x.com")).body.token}` };
  const biz = (await request(app).post("/businesses").set(a).send({ country: "EG", description: "A neighbourhood business serving local customers.", name: "Cafe", industry: "food" })).body;
  await store.saveProfile(biz.id, profile);
  const post = await store.createPost(biz.id, "winter menu", null);
  return { app, a, b, store, post, provider };
}
const ready = (s: Awaited<ReturnType<typeof setup>>) =>
  s.store.updatePost(s.post.id, { status: "draft_ready", content: { headline: "h", body: "b", hashtags: [], imagePrompt: "steaming latte on a wooden table" } });

describe("images", () => {
  it("brand prompt includes colours, tone, no-text rule", () => {
    const p = brandImagePrompt("a latte", profile);
    expect(p).toContain("#aa5500, cream");
    expect(p).toContain("warm, cozy");
    expect(p).toContain("no text");
  });

  it("generate -> fetch bytes -> approve; owner only", async () => {
    const s = await setup();
    expect((await request(s.app).post(`/posts/${s.post.id}/images`).set(s.a)).body.error).toBe("post_not_ready");
    await ready(s);
    const r = await request(s.app).post(`/posts/${s.post.id}/images`).set(s.a);
    expect(r.status).toBe(201);
    expect((s.provider as MockImageProvider).prompts[0]).toContain("steaming latte");
    expect((s.provider as MockImageProvider).prompts[0]).toContain("#aa5500");

    const file = await request(s.app).get(`/images/${r.body.id}`).set(s.a).buffer(true).parse((res, cb) => { const c: Buffer[] = []; res.on("data", (d: Buffer) => c.push(d)); res.on("end", () => cb(null, Buffer.concat(c))); });
    expect(file.headers["content-type"]).toContain("image/jpeg"); // stored compressed
    expect((file.body as Buffer).subarray(0, 2).toString("hex")).toBe("ffd8"); // a real JPEG

    expect((await request(s.app).get(`/images/${r.body.id}`).set(s.b)).status).toBe(404);
    expect((await request(s.app).post(`/images/${r.body.id}/approve`).set(s.b)).status).toBe(404);
    expect((await request(s.app).post(`/posts/${s.post.id}/images`).set(s.b)).status).toBe(404);
    expect((await request(s.app).post(`/images/${r.body.id}/approve`).set(s.a)).body.status).toBe("approved");
    expect((await request(s.app).post(`/images/${r.body.id}/reject`).set(s.a)).status).toBe(409);
    expect((await request(s.app).get(`/posts/${s.post.id}/images`).set(s.a)).body).toHaveLength(1);
  });

  it("says why an image could not be made, not just that it failed", async () => {
    const missing = await setup({ generate: async () => { throw new ImageProviderError("not_configured", "Image provider not configured"); } });
    await ready(missing);
    const noConfig = await request(missing.app).post(`/posts/${missing.post.id}/images`).set(missing.a);
    expect(noConfig.status).toBe(503);
    expect(noConfig.body).toEqual({ error: "image_not_configured" });

    const rejected = await setup({ generate: async () => { throw new ImageProviderError("auth", "Cloudflare image request failed: 401"); } });
    await ready(rejected);
    expect((await request(rejected.app).post(`/posts/${rejected.post.id}/images`).set(rejected.a)).body).toEqual({ error: "image_auth_failed" });

    const spent = await setup({ generate: async () => { throw new ImageProviderError("quota", "Cloudflare image request failed: 429"); } });
    await ready(spent);
    const outOfQuota = await request(spent.app).post(`/posts/${spent.post.id}/images`).set(spent.a);
    expect(outOfQuota.status).toBe(503);
    expect(outOfQuota.body).toEqual({ error: "image_quota_exceeded" });
  });

  it("provider failure gives 502 and stores nothing; capped at 5 per post", async () => {
    const bad = await setup(true);
    await ready(bad);
    const r = await request(bad.app).post(`/posts/${bad.post.id}/images`).set(bad.a);
    expect(r.status).toBe(502);
    expect(r.body).toEqual({ error: "image_failed" });
    expect(await bad.store.listImages(bad.post.id)).toHaveLength(0);

    const ok = await setup();
    await ready(ok);
    for (let i = 0; i < 5; i++) expect((await request(ok.app).post(`/posts/${ok.post.id}/images`).set(ok.a)).status).toBe(201);
    expect((await request(ok.app).post(`/posts/${ok.post.id}/images`).set(ok.a)).body.error).toBe("image_limit");
  });

  it("allows image creation after post approval but rejects it once published", async () => {
    const s = await setup();
    await ready(s);
    await s.store.updatePost(s.post.id, { status: "approved" });
    expect((await request(s.app).post(`/posts/${s.post.id}/images`).set(s.a)).status).toBe(201);
    expect((await s.store.getPost(s.post.id))!.status).toBe("approved");
    await s.store.updatePost(s.post.id, { status: "published" });
    expect((await request(s.app).post(`/posts/${s.post.id}/images`).set(s.a)).body.error).toBe("post_not_ready");
    expect(await s.store.listImages(s.post.id)).toHaveLength(1);
  });
});
