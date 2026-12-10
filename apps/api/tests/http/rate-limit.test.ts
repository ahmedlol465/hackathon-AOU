import request from "supertest";
import { describe, expect, it } from "vitest";
import { createApp } from "../../src/app.js";
import { createRateLimiter } from "../../src/http/rate-limit.js";
import { MockImageProvider } from "../../src/providers/images.js";
import { InlineQueue } from "../../src/jobs/post-queue.js";
import { MemoryStore } from "../../src/storage/index.js";
import { MockProvider } from "../../src/providers/llm.js";

const cfg = { port: 0, jwtSecret: "test-secret-test-secret" };
const appWith = (
  rateLimits?: { login?: { limit: number; windowMs: number }; register?: { limit: number; windowMs: number } },
  store: MemoryStore = new MemoryStore(),
) => createApp({ store, config: { ...cfg, ...(rateLimits ? { rateLimits } : {}) }, llm: new MockProvider(["x"]), queue: new InlineQueue(), images: new MockImageProvider() });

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

  it("keeps the count across an API restart, because it lives in storage", async () => {
    const store = new MemoryStore();
    const rule = { login: { limit: 1, windowMs: 60_000 } };
    const first = appWith(rule, store);
    await register(first, "a@b.com");
    expect((await login(first)).status).toBe(401);
    expect((await login(first)).status).toBe(429);

    // A brand-new app object on the same storage: a restarted (or second) API process.
    const second = appWith(rule, store);
    expect((await login(second)).status).toBe(429);
  });

  it("counts the client address, not the proxy, when the deployment trusts one proxy", async () => {
    const store = new MemoryStore();
    const app = createApp({
      store,
      config: { ...cfg, trustProxy: 1, rateLimits: { login: { limit: 1, windowMs: 60_000 } } },
      llm: new MockProvider(["x"]),
      queue: new InlineQueue(),
      images: new MockImageProvider(),
    });
    await register(app, "a@b.com");
    const attempt = (ip: string) => request(app).post("/auth/login").send({ email: "a@b.com", password: "wrong-password" }).set("x-forwarded-for", ip);
    expect((await attempt("203.0.113.9")).status).toBe(401);
    expect((await attempt("203.0.113.9")).status).toBe(429);
    // A different client behind the same proxy is a different budget.
    expect((await attempt("198.51.100.7")).status).toBe(401);
  });

  it("leaves normal use alone with the defaults", async () => {
    const app = appWith();
    await register(app, "a@b.com");
    for (let i = 0; i < 3; i++) expect((await login(app)).status).toBe(401);
    expect((await login(app, "password123")).status).toBe(200);
  });
});

describe("rate limiter", () => {
  it("counts per key in shared storage and reopens after the window", async () => {
    let clock = 1_000;
    const limiter = createRateLimiter({ limit: 2, windowMs: 60_000 }, new MemoryStore(), { name: "login", now: () => clock });
    expect(await limiter.check("ip-a")).toEqual({ allowed: true, retryAfterMs: 0 });
    expect((await limiter.check("ip-a")).allowed).toBe(true);
    const blocked = await limiter.check("ip-a");
    expect(blocked.allowed).toBe(false);
    expect(blocked.retryAfterMs).toBe(60_000);
    expect((await limiter.check("ip-b")).allowed).toBe(true); // a different client is unaffected

    clock += 59_999;
    expect((await limiter.check("ip-a")).allowed).toBe(false);
    clock += 1;
    expect(await limiter.check("ip-a")).toEqual({ allowed: true, retryAfterMs: 0 });
  });

  it("lets a request through when the counter store itself fails", async () => {
    const broken = {
      async hitRateLimit() { throw new Error("database is down"); },
      async peekRateLimit() { throw new Error("database is down"); },
      async resetRateLimit() { throw new Error("database is down"); },
    };
    const limiter = createRateLimiter({ limit: 1, windowMs: 1_000 }, broken, { name: "login" });
    expect((await limiter.check("ip-a")).allowed).toBe(true);
    expect((await limiter.check("ip-a")).allowed).toBe(true);
  });

  it("survives a restart and a second instance because the count is not in the process", async () => {
    const store = new MemoryStore();
    const rule = { limit: 2, windowMs: 60_000 };
    // Same storage, three separate limiter objects: a restart, then a second API process.
    const first = createRateLimiter(rule, store, { name: "login" });
    expect((await first.check("1.2.3.4")).allowed).toBe(true);
    expect((await first.check("1.2.3.4")).allowed).toBe(true);
    expect((await createRateLimiter(rule, store, { name: "login" }).check("1.2.3.4")).allowed).toBe(false);
    expect((await createRateLimiter(rule, store, { name: "login" }).check("1.2.3.4")).allowed).toBe(false);
  });
});
