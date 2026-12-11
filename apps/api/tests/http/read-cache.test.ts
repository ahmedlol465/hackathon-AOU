import express from "express";
import request from "supertest";
import { describe, expect, it } from "vitest";
import { cacheReads, createReadCache } from "../../src/http/read-cache.js";
import type { AuthedRequest } from "../../src/http/route.js";

/** A stand-in API: the gate resolves the owner from a header, and every read costs one "query". */
function build(ttlMs: number) {
  const app = express();
  app.use((req, _res, next) => { (req as AuthedRequest).userId = String(req.headers["x-owner"] ?? ""); next(); });
  app.use(cacheReads(createReadCache(ttlMs)));
  const counts = new Map<string, number>();
  app.get("/thing", (req, res) => {
    const owner = (req as AuthedRequest).userId!;
    counts.set(owner, (counts.get(owner) ?? 0) + 1);
    res.json({ owner, reads: counts.get(owner) });
  });
  app.get("/file", (_req, res) => void res.type("text/plain").send("bytes"));
  app.post("/thing", (_req, res) => void res.json({ ok: true }));
  app.get("/broken", (_req, res) => void res.status(500).json({ error: "internal_error" }));
  return { app, counts };
}

const get = (app: express.Express, owner: string, path = "/thing") => request(app).get(path).set("x-owner", owner);

describe("holding an owner's reads for a moment", () => {
  it("answers the second read without asking the database again", async () => {
    const { app, counts } = build(1_000);
    const first = await get(app, "alice");
    const second = await get(app, "alice");
    expect(first.body).toEqual({ owner: "alice", reads: 1 });
    expect(second.body).toEqual({ owner: "alice", reads: 1 });
    expect(second.headers["x-read-cache"]).toBe("hit");
    expect(counts.get("alice")).toBe(1);
  });

  it("never hands one owner's answer to another", async () => {
    const { app } = build(1_000);
    expect((await get(app, "alice")).body).toEqual({ owner: "alice", reads: 1 });
    expect((await get(app, "bob")).body).toEqual({ owner: "bob", reads: 1 });
    expect((await get(app, "bob")).headers["x-read-cache"]).toBe("hit");
  });

  it("forgets everything that owner held as soon as they write", async () => {
    const { app, counts } = build(1_000);
    await get(app, "alice");
    await get(app, "bob");
    await request(app).post("/thing").set("x-owner", "alice").send({});
    expect((await get(app, "alice")).body).toEqual({ owner: "alice", reads: 2 });
    // Bob wrote nothing, so his read is still his.
    expect((await get(app, "bob")).headers["x-read-cache"]).toBe("hit");
    expect(counts.get("bob")).toBe(1);
  });

  it("keeps a failed answer out of the cache", async () => {
    const { app } = build(1_000);
    await get(app, "alice", "/broken");
    expect((await get(app, "alice", "/broken")).headers["x-read-cache"]).toBe("miss");
  });

  it("lets go once the window has passed", async () => {
    const { app } = build(1);
    await get(app, "alice");
    await new Promise((resolve) => setTimeout(resolve, 10));
    expect((await get(app, "alice")).headers["x-read-cache"]).toBe("miss");
  });

  it("does not hold a file the owner downloads", async () => {
    const { app } = build(1_000);
    await get(app, "alice", "/file");
    expect((await get(app, "alice", "/file")).headers["x-read-cache"]).toBe("miss");
  });
});
