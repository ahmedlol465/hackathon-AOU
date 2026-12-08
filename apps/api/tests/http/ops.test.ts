import request from "supertest";
import { describe, expect, it, vi } from "vitest";
import { createApp } from "../../src/app.js";
import { InlineQueue } from "../../src/jobs/post-queue.js";
import { MockImageProvider } from "../../src/providers/images.js";
import { MockProvider } from "../../src/providers/llm.js";
import { MemoryStore } from "../../src/storage/index.js";

/** The cron hook: shared secret, one maintenance pass, and nothing to find when no secret is set. */
function build(cronSecret: string | undefined, maintenance?: () => Promise<void>) {
  return createApp({
    store: new MemoryStore(),
    config: { port: 0, jwtSecret: "test-secret-test-secret", cronSecret },
    llm: new MockProvider(() => "ok"),
    queue: new InlineQueue(),
    images: new MockImageProvider(),
    maintenance,
  });
}

describe("the maintenance endpoint", () => {
  it("does not exist when no cron secret is configured", async () => {
    const res = await request(build(undefined, async () => {})).get("/internal/sweep");
    expect(res.status).toBe(404);
    expect(res.body).toEqual({ error: "not_found" });
  });

  it("rejects a missing or wrong key without running maintenance", async () => {
    const maintenance = vi.fn(async () => {});
    const app = build("cron-secret-value", maintenance);
    expect((await request(app).get("/internal/sweep")).status).toBe(401);
    expect((await request(app).get("/internal/sweep").set("x-cron-key", "wrong")).status).toBe(401);
    expect((await request(app).get("/internal/sweep").query({ key: "wrong" })).status).toBe(401);
    expect(maintenance).not.toHaveBeenCalled();
  });

  it("runs one maintenance pass for the right key, in the header or the query", async () => {
    const maintenance = vi.fn(async () => {});
    const app = build("cron-secret-value", maintenance);
    const viaHeader = await request(app).get("/internal/sweep").set("x-cron-key", "cron-secret-value");
    expect(viaHeader.status).toBe(200);
    expect(viaHeader.body).toMatchObject({ ok: true });
    expect(Date.parse(viaHeader.body.sweptAt as string)).toBeGreaterThan(0);
    expect((await request(app).get("/internal/sweep").query({ key: "cron-secret-value" })).status).toBe(200);
    expect(maintenance).toHaveBeenCalledTimes(2);
  });

  it("says so when the process has no maintenance pass wired", async () => {
    const res = await request(build("cron-secret-value")).get("/internal/sweep").set("x-cron-key", "cron-secret-value");
    expect(res.status).toBe(503);
    expect(res.body).toEqual({ error: "maintenance_unavailable" });
  });

  it("reports a failing pass as a server error instead of pretending it swept", async () => {
    const app = build("cron-secret-value", async () => { throw new Error("database is down"); });
    const res = await request(app).get("/internal/sweep").set("x-cron-key", "cron-secret-value");
    expect(res.status).toBe(500);
    expect(res.body).toEqual({ error: "internal_error" });
  });
});
