import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import express from "express";
import request from "supertest";
import { describe, expect, it } from "vitest";
import { createWebApp } from "../../src/http/web-app.js";

/** The production shape: one origin, API under /api, the built app everywhere else. */
const directory = mkdtempSync(join(tmpdir(), "mysm-web-"));
mkdirSync(join(directory, "assets"));
writeFileSync(join(directory, "index.html"), '<!doctype html><html><body><div id="root"></div></body></html>');
writeFileSync(join(directory, "assets", "index-abc123.js"), "console.log('mysm')");

const api = express();
api.get("/ping", (_req, res) => void res.json({ ok: true }));
const app = createWebApp(api, directory);

describe("the production web app", () => {
  it("answers API calls under /api", async () => {
    const res = await request(app).get("/api/ping");
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ ok: true });
  });

  it("answers an unknown API or maintenance path with JSON, never with the app shell", async () => {
    for (const path of ["/api/nope", "/internal/sweep"]) {
      const res = await request(app).get(path);
      expect({ path, status: res.status }).toEqual({ path, status: 404 });
      expect(res.body).toEqual({ error: "not_found" });
    }
  });

  it("serves the app at the root and on a client route", async () => {
    for (const path of ["/", "/dashboard/123", "/settings?tab=publishing"]) {
      const res = await request(app).get(path);
      expect({ path, status: res.status }).toEqual({ path, status: 200 });
      expect(res.text).toContain('<div id="root">');
    }
  });

  it("serves built assets with their own content type", async () => {
    const res = await request(app).get("/assets/index-abc123.js");
    expect(res.status).toBe(200);
    expect(res.headers["content-type"]).toContain("javascript");
    expect(res.text).toBe("console.log('mysm')");
  });

  it("lets a browser keep an asset whose name carries the build hash", async () => {
    const res = await request(app).get("/assets/index-abc123.js");
    expect(res.headers["cache-control"]).toBe("public, max-age=31536000, immutable");
  });

  it("lets the host's shared cache hold the document root for a minute", async () => {
    for (const path of ["/", "/index.html"]) {
      const res = await request(app).get(path);
      expect({ path, cache: res.headers["cache-control"] }).toEqual({ path, cache: "public, max-age=0, s-maxage=60" });
    }
  });

  it("does not cache a client route, which must follow the current build", async () => {
    const res = await request(app).get("/dashboard/123");
    expect(res.headers["cache-control"]).toBe("no-store");
  });
});
