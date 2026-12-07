import { mkdtemp, readFile, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { crc32 } from "node:zlib";
import request from "supertest";
import { postReply } from "../support/post-replies.js";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../../src/app.js";
import { MockImageProvider } from "../../src/providers/images.js";
import { buildZip } from "../../src/lib/zip.js";
import { MockProvider, type LlmMessage } from "../../src/providers/llm.js";
import { DbBlobs, extForMime, FsBlobs, type ImageBlobs } from "../../src/providers/blobs.js";
import { makePostHandler } from "../../src/modules/posts/ai/handler.js";
import { InlineQueue } from "../../src/jobs/post-queue.js";
import { MemoryStore } from "../../src/storage/index.js";

const cfg = { port: 0, jwtSecret: "test-secret-test-secret" };
const strat = { positioning: "p", pillars: [{ name: "Tips", description: "d" }], channels: ["instagram"], postsPerWeek: 3, kpis: ["reach"] };
const content = { headline: "Hello", body: "Body", hashtags: ["#a", "#b"], imagePrompt: "a cup of coffee" };
const good = (m: LlmMessage[]) => postReply(m, content);

/** Reads entry names and data out of a store-only zip without any dependency. */
function unzipNames(zip: Buffer): string[] {
  const eocd = zip.length - 22;
  expect(zip.readUInt32LE(eocd)).toBe(0x06054b50);
  const count = zip.readUInt16LE(eocd + 10);
  const names: string[] = [];
  let p = zip.readUInt32LE(eocd + 16);
  for (let i = 0; i < count; i++) {
    expect(zip.readUInt32LE(p)).toBe(0x02014b50);
    const nameLen = zip.readUInt16LE(p + 28);
    names.push(zip.subarray(p + 46, p + 46 + nameLen).toString("utf8"));
    p += 46 + nameLen;
  }
  return names;
}
function unzipAll(zip: Buffer): Map<string, Buffer> {
  const out = new Map<string, Buffer>();
  let p = 0;
  while (zip.readUInt32LE(p) === 0x04034b50) {
    const nameLen = zip.readUInt16LE(p + 26);
    const size = zip.readUInt32LE(p + 18);
    const name = zip.subarray(p + 30, p + 30 + nameLen).toString("utf8");
    const data = zip.subarray(p + 30 + nameLen, p + 30 + nameLen + size);
    expect(zip.readUInt32LE(p + 14)).toBe(crc32(data));
    out.set(name, data);
    p += 30 + nameLen + size;
  }
  return out;
}
function unzipFirst(zip: Buffer): { name: string; data: Buffer } {
  expect(zip.readUInt32LE(0)).toBe(0x04034b50);
  const nameLen = zip.readUInt16LE(26);
  const size = zip.readUInt32LE(18);
  const name = zip.subarray(30, 30 + nameLen).toString("utf8");
  const data = zip.subarray(30 + nameLen, 30 + nameLen + size);
  expect(zip.readUInt32LE(14)).toBe(crc32(data)); // stored crc matches the bytes
  return { name, data };
}

const bin = (r: import("supertest").Test) => r.buffer(true).parse((res, cb) => { const c: Buffer[] = []; res.on("data", (d: Buffer) => c.push(d)); res.on("end", () => cb(null, Buffer.concat(c))); });

async function setup(blobs?: ImageBlobs) {
  const store = new MemoryStore();
  const llm = new MockProvider(good);
  const queue = new InlineQueue();
  queue.setHandler(makePostHandler(store, llm));
  const app = createApp({ store, config: cfg, llm, queue, images: new MockImageProvider(), blobs });
  const reg = (e: string) => request(app).post("/auth/register").send({ email: e, password: "password123", name: "N" });
  const a = { authorization: `Bearer ${(await reg("a@x.com")).body.token}` };
  const b = { authorization: `Bearer ${(await reg("b@x.com")).body.token}` };
  const biz = (await request(app).post("/businesses").set(a).send({ country: "EG", description: "A neighbourhood business serving local customers.", name: "Cafe", industry: "food" })).body;
  await store.saveProfile(biz.id, { summary: "s", audience: "a", tone: ["x"], valueProps: ["v"], competitors: [], goals: ["g"], colors: [] });
  await store.saveStrategy(biz.id, strat, "approved");
  const post = (await request(app).post(`/businesses/${biz.id}/posts`).set(a).send({ request: "announce winter menu" })).body;
  await queue.drain();
  return { app, a, b, store, post };
}

let dir: string;
beforeEach(async () => { dir = await mkdtemp(path.join(tmpdir(), "aou-media-")); });
afterEach(async () => { await rm(dir, { recursive: true, force: true }); });

describe("buildZip", () => {
  it("writes a valid store-only zip: names, order, crc", () => {
    const zip = buildZip([
      { name: "caption.txt", data: Buffer.from("Hello\n") },
      { name: "meta.json", data: Buffer.from("{}") },
    ]);
    expect(unzipNames(zip)).toEqual(["caption.txt", "meta.json"]);
    const first = unzipFirst(zip);
    expect(first.name).toBe("caption.txt");
    expect(first.data.toString()).toBe("Hello\n");
  });
});

describe("FsBlobs", () => {
  it("roundtrips bytes by id and misses unknown ids", async () => {
    const blobs = await FsBlobs.open(dir);
    await blobs.put("img-1", Buffer.from([1, 2, 3]), ".png");
    expect(await readdir(dir)).toEqual(["img-1.png"]);
    expect([...(await blobs.get("img-1"))!]).toEqual([1, 2, 3]);
    expect(await blobs.get("nope")).toBeNull();
  });
  it("extForMime maps mime types and rejects junk", () => {
    expect(extForMime("image/png")).toBe(".png");
    expect(extForMime("image/jpeg")).toBe(".jpeg");
    expect(extForMime("weird")).toBe(".bin");
  });
});

describe("post export", () => {
  it("returns a publish-ready zip with caption, hashtags, prompt, meta and images", async () => {
    const { app, a, post } = await setup();
    await request(app).post(`/posts/${post.id}/images`).set(a); // one draft image (mock 1x1 png)
    const r = await bin(request(app).get(`/posts/${post.id}/export`).set(a));
    expect(r.status).toBe(200);
    expect(r.headers["content-type"]).toContain("application/zip");
    expect(r.headers["content-disposition"]).toContain(`post-${post.id}.zip`);
    const zip = r.body as Buffer;
    expect(unzipNames(zip)).toEqual(["caption.txt", "hashtags.txt", "image-prompt.txt", "meta.json", "image-1-draft.jpeg"]);
    expect(unzipFirst(zip).data.toString()).toBe("Hello\n\nBody\n");
    const all = unzipAll(zip);
    expect([...all.keys()]).toEqual(["caption.txt", "hashtags.txt", "image-prompt.txt", "meta.json", "image-1-draft.jpeg"]);
    expect(all.get("caption.txt")!.toString()).toBe("Hello\n\nBody\n");
    expect(all.get("hashtags.txt")!.toString()).toBe("#a #b\n");
    const meta = JSON.parse(all.get("meta.json")!.toString());
    expect(meta.channel).toBeNull(); // setup creates the post without a channel
    expect(meta.status).toBe("draft_ready");
    expect(all.get("image-1-draft.jpeg")!.subarray(0, 2).toString("hex")).toBe("ffd8"); // a real JPEG
  });

  it("guards: owner only, and content must exist", async () => {
    const { app, a, b, post, store } = await setup();
    expect((await request(app).get(`/posts/${post.id}/export`).set(b)).status).toBe(404);
    await store.updatePost(post.id, { content: null });
    const r = await request(app).get(`/posts/${post.id}/export`).set(a);
    expect(r.status).toBe(409);
    expect(r.body.error).toBe("post_not_ready");
  });
});

describe("blob backends", () => {
  it("FsBlobs: bytes land on disk, DB row stays empty, download streams from disk", async () => {
    const blobs = await FsBlobs.open(dir);
    const { app, a, store, post } = await setup(blobs);
    const img = (await request(app).post(`/posts/${post.id}/images`).set(a)).body;
    expect((await store.getImage(img.id))!.data.length).toBe(0); // metadata only in the DB
    const file = path.join(dir, `${img.id}.jpeg`); // stored compressed
    const onDisk = await readFile(file);
    expect(onDisk.length).toBeGreaterThan(0);
    const r = await bin(request(app).get(`/images/${img.id}`).set(a));
    expect(r.status).toBe(200);
    expect(r.headers["content-type"]).toContain("image/jpeg"); // stored compressed
    expect((r.body as Buffer).equals(onDisk)).toBe(true);
  });

  it("DbBlobs (default): bytes stay in the DB and download serves them", async () => {
    const { app, a, store, post } = await setup(new DbBlobs());
    const img = (await request(app).post(`/posts/${post.id}/images`).set(a)).body;
    expect((await store.getImage(img.id))!.data.length).toBeGreaterThan(0);
    expect((await request(app).get(`/images/${img.id}`).set(a)).status).toBe(200);
  });

  it("blob write failure falls back to storing bytes in the DB", async () => {
    const broken: ImageBlobs = { keepDbCopy: false, put: async () => { throw new Error("disk full"); }, get: async () => null };
    const { app, a, store, post } = await setup(broken);
    const r = await request(app).post(`/posts/${post.id}/images`).set(a);
    expect(r.status).toBe(201);
    expect((await store.getImage(r.body.id))!.data.length).toBeGreaterThan(0); // fallback worked
    expect((await request(app).get(`/images/${r.body.id}`).set(a)).status).toBe(200);
  });
});
