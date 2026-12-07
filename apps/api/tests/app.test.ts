import request from "supertest";
import { beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../src/app.js";
import { MockImageProvider } from "../src/providers/images.js";
import { InlineQueue } from "../src/jobs/post-queue.js";
import { MemoryStore } from "../src/storage/index.js";
import { MockProvider } from "../src/providers/llm.js";

const cfg = { port: 0, jwtSecret: "test-secret-test-secret" };
let app: ReturnType<typeof createApp>;
beforeEach(() => { app = createApp({ store: new MemoryStore(), config: cfg, llm: new MockProvider(["unused"]), queue: new InlineQueue(), images: new MockImageProvider() }); });

const reg = (email = "a@b.com") =>
  request(app).post("/auth/register").send({ email, password: "password123", name: "Ann" });

describe("api", () => {
  it("health", async () => { expect((await request(app).get("/health")).body).toEqual({ status: "ok" }); });

  it("registers, rejects duplicates, rejects bad input", async () => {
    expect((await reg()).status).toBe(201);
    expect((await reg("A@B.com")).status).toBe(409);
    expect((await request(app).post("/auth/register").send({ email: "x", password: "1" })).status).toBe(400);
  });

  it("logs in with right password only", async () => {
    await reg();
    expect((await request(app).post("/auth/login").send({ email: "a@b.com", password: "password123" })).status).toBe(200);
    expect((await request(app).post("/auth/login").send({ email: "a@b.com", password: "nope" })).status).toBe(401);
  });

  it("business registration needs auth and is per owner", async () => {
    expect((await request(app).post("/businesses").send({})).status).toBe(401);
    const t1 = (await reg("one@x.com")).body.token as string;
    const t2 = (await reg("two@x.com")).body.token as string;
    const created = await request(app).post("/businesses").set("authorization", `Bearer ${t1}`).send({ country: "EG", description: "A neighbourhood business serving local customers.", name: "Cafe", industry: "food" });
    expect(created.status).toBe(201);
    expect((await request(app).get("/businesses").set("authorization", `Bearer ${t1}`)).body).toHaveLength(1);
    expect((await request(app).get("/businesses").set("authorization", `Bearer ${t2}`)).body).toHaveLength(0);
    expect((await request(app).post("/businesses").set("authorization", `Bearer ${t1}`).send({ name: "" })).status).toBe(400);
  });

  it("requires country and meaningful description at the API boundary", async () => {
    const auth = { authorization: `Bearer ${(await reg()).body.token}` };
    const valid = { name: "Cafe", industry: "coffee", country: "EG", description: "Coffee and fresh pastries for local students.", intake: { language: "ar" } };
    for (const invalid of [{ ...valid, country: undefined }, { ...valid, country: "" }, { ...valid, country: "Atlantis" }, { ...valid, description: undefined }, { ...valid, description: "   " }, { ...valid, name: "  " }]) {
      expect((await request(app).post("/businesses").set(auth).send(invalid)).status).toBe(400);
    }
    const response = await request(app).post("/businesses").set(auth).send(valid);
    expect(response.status).toBe(201);
    expect(response.body).toMatchObject(valid);
  });
});

describe("GET /usage", () => {
  it("counts only the caller's own businesses, and can be asked per business", async () => {
    const store = new MemoryStore();
    const app2 = createApp({ store, config: cfg, llm: new MockProvider(["unused"]), queue: new InlineQueue(), images: new MockImageProvider() });
    expect((await request(app2).get("/usage")).status).toBe(401);
    const registered = await request(app2).post("/auth/register").send({ email: "u@x.com", password: "password123", name: "U" });
    const a = { authorization: `Bearer ${registered.body.token}` };
    const biz = (await request(app2).post("/businesses").set(a).send({ name: "Cafe", industry: "food", country: "EG", description: "A neighbourhood cafe serving local students." })).body;
    const otherUser = (await store.createUser({ email: "v@x.com", name: "V", passwordHash: "h" }))!;
    const otherBiz = await store.createBusiness(otherUser.id, { name: "Elsewhere", industry: "food" });

    await store.logUsage({ at: new Date().toISOString(), model: "m1", promptTokens: 10, completionTokens: 5, latencyMs: 100, ok: true, error: null, businessId: biz.id });
    await store.logUsage({ at: new Date().toISOString(), model: "m1", promptTokens: null, completionTokens: null, latencyMs: 0, ok: false, error: "LLM request failed: 503", businessId: biz.id });
    await store.logUsage({ at: new Date().toISOString(), model: "m2", promptTokens: 99, completionTokens: 99, latencyMs: 1, ok: true, error: null, businessId: otherBiz.id });

    const r = await request(app2).get("/usage").set(a);
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ calls: 2, errors: 1, byModel: { m1: { calls: 2, promptTokens: 10, completionTokens: 5, errors: 1 } } });
    expect(r.body.byModel.m2).toBeUndefined(); // somebody else's business is not in the numbers
    expect(r.body.recent).toHaveLength(2);

    const perBusiness = await request(app2).get(`/businesses/${biz.id}/usage`).set(a);
    expect(perBusiness.body.calls).toBe(2);
    expect((await request(app2).get(`/businesses/${otherBiz.id}/usage`).set(a)).status).toBe(404);
  });
});
