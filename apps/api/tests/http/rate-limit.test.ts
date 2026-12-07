import request from "supertest";
import { describe, expect, it } from "vitest";
import { createApp } from "../../src/app.js";
import { createRateLimiter } from "../../src/http/rate-limit.js";
import { MockImageProvider } from "../../src/providers/images.js";
import { InlineQueue } from "../../src/jobs/post-queue.js";
import { MemoryStore } from "../../src/storage/index.js";
import { MockProvider } from "../../src/providers/llm.js";

const cfg = { port: 0, jwtSecret: "test-secret-test-secret" };
const appWith = (rateLimits?: { login?: { limit: number; windowMs: number }; register?: { limit: number; windowMs: number } }) =>
  createApp({ store: new MemoryStore(), config: { ...cfg, ...(rateLimits ? { rateLimits } : {}) }, llm: new MockProvider(["x"]), queue: new InlineQueue(), images: new MockImageProvider() });

const register = (app: ReturnType<typeof createApp>, email: string) =>
  request(app).post("/auth/register").send({ email, password: "password123", name: "Ann" });
const login = (app: ReturnType<typeof createApp>, password = "wrong-password") =>
  request(app).post("/auth/login").send({ email: "a@b.com", password });

describe("auth rate limits", () => {
  it("blocks password guessing after the configured number of attempts", async () => {
    const app = appWith({ login: { limit: 2, windowMs: 60_000 } });
    await register(app, "a@b.com");

    expect((await login(app)).status).toBe(401);
    expect((await login(app)).status).toBe(401);
    const blocked = await login(app);
    expect(blocked.status).toBe(429);
    expect(blocked.body).toMatchObject({ error: "too_many_attempts" });
    expect(Number(blocked.headers["retry-after"])).toBeGreaterThan(0);
    // Even the right password is refused while the window is open.
    expect((await login(app, "password123")).status).toBe(429);
  });

  it("blocks repeated registrations from one client", async () => {
    const app = appWith({ register: { limit: 1, windowMs: 60_000 } });
    expect((await register(app, "one@b.com")).status).toBe(201);
    const blocked = await register(app, "two@b.com");
    expect(blocked.status).toBe(429);
    expect(blocked.body).toMatchObject({ error: "too_many_attempts" });
  });

  it("leaves normal use alone with the defaults", async () => {
    const app = appWith();
    await register(app, "a@b.com");
    for (let i = 0; i < 3; i++) expect((await login(app)).status).toBe(401);
    expect((await login(app, "password123")).status).toBe(200);
  });
});

describe("rate limiter", () => {
  it("counts per key and reopens after the window", () => {
    let clock = 1_000;
    const limiter = createRateLimiter({ limit: 2, windowMs: 60_000 }, () => clock);
    expect(limiter.check("ip-a")).toEqual({ allowed: true, retryAfterMs: 0 });
    expect(limiter.check("ip-a").allowed).toBe(true);
    const blocked = limiter.check("ip-a");
    expect(blocked.allowed).toBe(false);
    expect(blocked.retryAfterMs).toBe(60_000);
    expect(limiter.check("ip-b").allowed).toBe(true);       // a different client is unaffected

    clock += 59_999;
    expect(limiter.check("ip-a").allowed).toBe(false);
    clock += 1;
    expect(limiter.check("ip-a")).toEqual({ allowed: true, retryAfterMs: 0 });
  });

  it("starts a fresh window from the first request after expiry", () => {
    let clock = 0;
    const limiter = createRateLimiter({ limit: 1, windowMs: 1_000 }, () => clock);
    expect(limiter.check("k").allowed).toBe(true);
    clock = 1_000;
    expect(limiter.check("k").allowed).toBe(true);
    expect(limiter.check("k").allowed).toBe(false);
    expect(limiter.check("k").retryAfterMs).toBe(1_000);
  });
});
