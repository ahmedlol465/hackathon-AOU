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

  it("keeps the server-rendered landing private to each request and caches the static root for a minute", async () => {
    const landing = await request(app).get("/");
    expect(landing.headers["cache-control"]).toBe("no-store");
    expect(landing.text).toContain("Content that starts from understanding your business");

    const staticRoot = await request(app).get("/index.html");
    expect(staticRoot.headers["cache-control"]).toBe("public, max-age=0, s-maxage=60");
  });

  it("does not cache a client route, which must follow the current build", async () => {
    const res = await request(app).get("/dashboard/123");
    expect(res.headers["cache-control"]).toBe("no-store");
  });
});

describe("the pages a stranger can read without signing in", () => {
  it("answers /about with real HTML, no bundle needed", async () => {
    const res = await request(app).get("/about");
    expect(res.status).toBe(200);
    expect(res.headers["content-type"]).toContain("text/html");
    // The content a search engine reads is in the response, not assembled by JavaScript later.
    expect(res.text).toContain("<h1");
    expect(res.text).toContain("سند");
    expect(res.text).toContain("مجاني");
    expect(res.text).toContain('<link rel="canonical" href="https://sanad.tedora.net/about"');
    expect(res.text).toContain('"@type":"SoftwareApplication"');
    expect(res.text).not.toContain('<div id="root">');
  });

  it("serves /about with and without the trailing slash, and lets a crawler keep it for an hour", async () => {
    const res = await request(app).get("/about/");
    expect(res.status).toBe(200);
    expect(res.headers["cache-control"]).toBe("public, max-age=3600");
  });

  it("puts the landing's own words inside the mount point at the root, where React replaces them", async () => {
    const res = await request(app).get("/");
    expect(res.text).toContain('<div id="root"><style>');
    expect(res.text).toContain("Content that starts from understanding your business");
    expect(res.text).toContain("مجاني");
    expect(res.text).toContain('href="/about"');
  });

  it("leaves every other route with the bare shell", async () => {
    for (const path of ["/b/abc/studio", "/login", "/dashboard"]) {
      const res = await request(app).get(path);
      expect({ path, body: res.text.includes("Content that starts from understanding your business") }).toEqual({ path, body: false });
    }
  });
});
