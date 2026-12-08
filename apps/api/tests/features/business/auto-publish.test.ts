import request from "supertest";
import { describe, expect, it } from "vitest";
import { createApp } from "../../../src/app.js";
import { MockProvider } from "../../../src/providers/llm.js";
import { MockImageProvider } from "../../../src/providers/images.js";
import { InlineQueue } from "../../../src/jobs/post-queue.js";
import { MemoryStore } from "../../../src/storage/index.js";

const cfg = { port: 0, jwtSecret: "test-secret-test-secret" };

async function setup() {
  const store = new MemoryStore();
  const app = createApp({ store, config: cfg, llm: new MockProvider(() => "q"), queue: new InlineQueue(), images: new MockImageProvider() });
  const reg = (email: string) => request(app).post("/auth/register").send({ email, password: "password123", name: "N" });
  const a = { authorization: `Bearer ${(await reg("a@x.com")).body.token}` };
  const b = { authorization: `Bearer ${(await reg("b@x.com")).body.token}` };
  const biz = (await request(app).post("/businesses").set(a).send({ country: "EG", description: "A neighbourhood business serving local customers.", name: "Cafe", industry: "food" })).body;
  return { app, a, b, biz };
}

describe("workspace country", () => {
  it("is set by the owner and rejects an unknown code", async () => {
    const { app, a, b, biz } = await setup();
    expect((await request(app).put(`/businesses/${biz.id}/country`).set(a).send({ country: "EG" })).body).toEqual({ country: "EG" });
    expect((await request(app).get("/businesses").set(a)).body[0].country).toBe("EG");
    expect((await request(app).put(`/businesses/${biz.id}/country`).set(b).send({ country: "EG" })).body.error).toBe("not_found");
    expect((await request(app).put(`/businesses/${biz.id}/country`).set(a).send({ country: "ZZ" })).status).toBe(400);
  });
});

describe("automatic publishing", () => {
  it("stays off until the owner turns it on, and only the owner can", async () => {
    const { app, a, b, biz } = await setup();
    expect(biz.autoPublish).toBe(false);
    expect((await request(app).put(`/businesses/${biz.id}/auto-publish`).set(a).send({ enabled: true })).body).toEqual({ autoPublish: true });
    expect((await request(app).get("/businesses").set(a)).body[0].autoPublish).toBe(true);
    expect((await request(app).put(`/businesses/${biz.id}/auto-publish`).set(b).send({ enabled: true })).body.error).toBe("not_found");
    expect((await request(app).put(`/businesses/${biz.id}/auto-publish`).set(a).send({ enabled: "yes" })).status).toBe(400);
    expect((await request(app).put(`/businesses/${biz.id}/auto-publish`).set(a).send({ enabled: false })).body).toEqual({ autoPublish: false });
  });
});
