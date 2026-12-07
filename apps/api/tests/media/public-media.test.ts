import request from "supertest";
import { describe, expect, it } from "vitest";
import { createApp } from "../../src/app.js";
import { InlineQueue } from "../../src/jobs/post-queue.js";
import { mediaSecret, publicImageUrl } from "../../src/lib/media-signature.js";
import { MockImageProvider } from "../../src/providers/images.js";
import { MockProvider } from "../../src/providers/llm.js";
import { MemoryStore } from "../../src/storage/index.js";

const cfg = { port: 0, jwtSecret: "test-secret-test-secret", publicMediaBaseUrl: "https://api.example.test" };
const secret = mediaSecret(cfg.jwtSecret);
const profile = { summary: "Cozy cafe", audience: "Students", tone: ["warm"], valueProps: ["Fresh"], competitors: [], goals: ["Grow"], colors: ["#7b4a2d"] };
const content = { headline: "Hello", body: "Body", hashtags: ["#a"], imagePrompt: "a cup" };

/** Boots the app and returns one approved and one draft image, both owned by the same user. */
async function setup() {
  const store = new MemoryStore();
  const app = createApp({ store, config: cfg, llm: new MockProvider(["unused"]), queue: new InlineQueue(), images: new MockImageProvider() });
  const token = (await request(app).post("/auth/register").send({ email: "a@x.com", password: "password123", name: "A" })).body.token as string;
  const auth = { authorization: `Bearer ${token}` };
  const biz = (await request(app).post("/businesses").set(auth).send({ name: "Cafe", industry: "food", country: "EG", description: "A neighbourhood cafe serving local students." })).body;
  await store.saveProfile(biz.id, profile);
  const post = await store.createPost(biz.id, "announce winter menu", "instagram");
  await store.updatePost(post.id, { status: "draft_ready", content });
  const approved = (await request(app).post(`/posts/${post.id}/images`).set(auth)).body.id as string;
  const draft = (await request(app).post(`/posts/${post.id}/images`).set(auth)).body.id as string;
  await request(app).post(`/images/${approved}/approve`).set(auth);
  return { app, auth, approved, draft };
}

const pathOf = (url: string | null) => {
  expect(url).toBeTruthy();
  return new URL(url!).pathname + new URL(url!).search;
};

describe("public image links", () => {
  it("serves an approved image to a caller with no token", async () => {
    const { app, approved } = await setup();
    const res = await request(app).get(pathOf(publicImageUrl(cfg.publicMediaBaseUrl, approved, secret)));
    expect(res.status).toBe(200);
    expect(res.headers["content-type"]).toContain("image/jpeg");
    expect(res.headers["cache-control"]).toContain("public");
    expect(res.body.length).toBeGreaterThan(0);
  });

  it("keeps a draft image private, even with a valid signature", async () => {
    const { app, draft } = await setup();
    expect((await request(app).get(pathOf(publicImageUrl(cfg.publicMediaBaseUrl, draft, secret)))).status).toBe(404);
  });

  it("rejects a missing or wrong signature", async () => {
    const { app, approved } = await setup();
    expect((await request(app).get(`/public/images/${approved}`)).status).toBe(404);
    expect((await request(app).get(`/public/images/${approved}?sig=${"0".repeat(32)}`)).status).toBe(404);
    // A signature minted for one image does not open another.
    const { approved: other } = await setup();
    const foreign = new URL(publicImageUrl(cfg.publicMediaBaseUrl, other, secret)!).searchParams.get("sig");
    expect((await request(app).get(`/public/images/${approved}?sig=${foreign}`)).status).toBe(404);
  });

  it("has no public url when PUBLIC_MEDIA_BASE_URL is unset", () => {
    expect(publicImageUrl(undefined, "11111111-1111-4111-8111-111111111111", secret)).toBeNull();
  });

  it("leaves the owner-only image route unchanged", async () => {
    const { app, auth, approved } = await setup();
    expect((await request(app).get(`/images/${approved}`).set(auth)).status).toBe(200);
    expect((await request(app).get(`/images/${approved}`)).status).toBe(401);
  });
});
