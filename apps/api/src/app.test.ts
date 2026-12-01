import request from "supertest";
import { beforeEach, describe, expect, it } from "vitest";
import { createApp } from "./app.js";
import { MockImageProvider } from "./images.js";
import { InlineQueue } from "./queue.js";
import { MemoryStore } from "./store.js";
import { MockProvider } from "./llm.js";

const cfg = { port: 0, jwtSecret: "test-secret-test-secret" };
let app: ReturnType<typeof createApp>;
beforeEach(() => { app = createApp(new MemoryStore(), cfg, new MockProvider(["unused"]), new InlineQueue(), new MockImageProvider()); });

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
    const created = await request(app).post("/businesses").set("authorization", `Bearer ${t1}`).send({ name: "Cafe", industry: "food" });
    expect(created.status).toBe(201);
    expect((await request(app).get("/businesses").set("authorization", `Bearer ${t1}`)).body).toHaveLength(1);
    expect((await request(app).get("/businesses").set("authorization", `Bearer ${t2}`)).body).toHaveLength(0);
    expect((await request(app).post("/businesses").set("authorization", `Bearer ${t1}`).send({ name: "" })).status).toBe(400);
  });
});
