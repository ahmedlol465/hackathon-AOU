import request from "supertest";
import { describe, expect, it } from "vitest";
import { createApp } from "../../src/app.js";
import { createLoginGuard } from "../../src/modules/auth/login-guard.js";
import { MockImageProvider } from "../../src/providers/images.js";
import { InlineQueue } from "../../src/jobs/post-queue.js";
import { MemoryStore } from "../../src/storage/index.js";
import { MockProvider } from "../../src/providers/llm.js";
import type { AccountLockRule } from "../../src/lib/config.js";

const cfg = { port: 0, jwtSecret: "test-secret-test-secret" };
const lock: AccountLockRule = { limit: 2, windowMs: 60 * 60_000, firstLockMs: 60_000, maxLockMs: 60 * 60_000 };

/** A wide address limit, so these tests exercise the account rule and nothing else. */
const appWith = (account: AccountLockRule = lock) => {
  const store = new MemoryStore();
  const app = createApp({
    store,
    config: { ...cfg, rateLimits: { login: { limit: 10_000, windowMs: 60_000 }, account } },
    llm: new MockProvider(["x"]),
    queue: new InlineQueue(),
    images: new MockImageProvider(),
  });
  return { app, store };
};

const signUp = (app: ReturnType<typeof createApp>, email: string) =>
  request(app).post("/auth/register").send({ email, password: "password123", name: "Ann" });
const signIn = (app: ReturnType<typeof createApp>, email: string, password = "wrong-password") =>
  request(app).post("/auth/login").send({ email, password });

describe("an account that is being guessed", () => {
  it("has to wait after its run of failures, even for the right password", async () => {
    const { app } = appWith();
    await signUp(app, "a@b.com");

    expect((await signIn(app, "a@b.com")).status).toBe(401);
    expect((await signIn(app, "a@b.com")).status).toBe(401);

    const held = await signIn(app, "a@b.com", "password123");
    expect(held.status).toBe(429);
    expect(held.body).toMatchObject({ error: "too_many_attempts" });
    expect(Number(held.headers["retry-after"] ?? held.body.retryAfterSeconds)).toBeGreaterThan(0);
  });

  it("holds the account whatever address the guesses come from", async () => {
    const { app } = appWith();
    await signUp(app, "a@b.com");
    await signIn(app, "a@b.com").set("x-forwarded-for", "203.0.113.9");
    await signIn(app, "a@b.com").set("x-forwarded-for", "198.51.100.7");

    // A third, fresh address still finds the account waiting: the count belongs to the account.
    expect((await signIn(app, "a@b.com", "password123").set("x-forwarded-for", "192.0.2.55")).status).toBe(429);
  });

  it("leaves another account on the same address alone", async () => {
    const { app } = appWith();
    await signUp(app, "a@b.com");
    await signUp(app, "c@b.com");
    await signIn(app, "a@b.com");
    await signIn(app, "a@b.com");
    expect((await signIn(app, "a@b.com", "password123")).status).toBe(429);

    expect((await signIn(app, "c@b.com", "password123")).status).toBe(200);
  });

  it("forgets the run as soon as the right password arrives", async () => {
    const { app } = appWith();
    await signUp(app, "a@b.com");
    expect((await signIn(app, "a@b.com")).status).toBe(401);
    expect((await signIn(app, "a@b.com", "password123")).status).toBe(200);

    // One more mistake afterwards is a mistake, not the start of a block.
    expect((await signIn(app, "a@b.com")).status).toBe(401);
    expect((await signIn(app, "a@b.com", "password123")).status).toBe(200);
  });

  it("does not reveal whether the address has an account", async () => {
    const { app } = appWith();
    const unknown = await signIn(app, "nobody@b.com");
    expect(unknown.status).toBe(401);
    expect(unknown.body).toEqual({ error: "invalid_credentials" });
  });
});

describe("login guard", () => {
  it("makes each further block wait longer than the one before", async () => {
    let clock = 1_000_000;
    const counters = new MemoryStore();
    const guard = createLoginGuard(counters, { limit: 2, windowMs: 60 * 60_000, firstLockMs: 60_000, maxLockMs: 20 * 60_000 }, () => clock);
    const waitAfter = async () => {
      const held = await counters.peekRateLimit(`login-lock:${(await import("node:crypto")).createHash("sha256").update("a@b.com").digest("hex")}`, new Date(clock).toISOString());
      return held ? Date.parse(held.resetAt) - clock : 0;
    };

    await guard.recordFailure("a@b.com");
    expect(await waitAfter()).toBe(0); // one failure is not a run yet
    await guard.recordFailure("a@b.com");
    expect(await waitAfter()).toBe(60_000);

    // The block expires, the account tries again and gets another wrong password.
    clock += 60_001;
    await guard.recordFailure("a@b.com");
    expect(await waitAfter()).toBe(120_000);

    clock += 120_001;
    await guard.recordFailure("a@b.com");
    expect(await waitAfter()).toBe(240_000);
  });

  it("never holds an account longer than the configured maximum", async () => {
    let clock = 1_000_000;
    const counters = new MemoryStore();
    const guard = createLoginGuard(counters, { limit: 1, windowMs: 60 * 60_000, firstLockMs: 60_000, maxLockMs: 120_000 }, () => clock);
    for (let i = 0; i < 12; i++) { await guard.recordFailure("a@b.com"); clock += 1_000; }
    await guard.check("a@b.com").catch((e: { details: { retryAfterSeconds: number } }) => {
      expect(e.details.retryAfterSeconds).toBeLessThanOrEqual(120);
    });
  });

  it("lets the attempt through when the counter store is broken", async () => {
    const broken = {
      async hitRateLimit() { throw new Error("database is down"); },
      async peekRateLimit() { throw new Error("database is down"); },
      async resetRateLimit() { throw new Error("database is down"); },
    };
    const guard = createLoginGuard(broken, lock);
    await expect(guard.check("a@b.com")).resolves.toBeUndefined();
    await expect(guard.recordFailure("a@b.com")).resolves.toBeUndefined();
    await expect(guard.clear("a@b.com")).resolves.toBeUndefined();
  });
});
