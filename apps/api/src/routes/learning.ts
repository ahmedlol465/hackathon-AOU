import type { Express } from "express";
import { postMetrics } from "@aou/shared";
import type { AppContext } from "../http/context.js";
import type { Http } from "../http/helpers.js";
import type { AuthedRequest } from "../http/helpers.js";

export function learningRoutes(app: Express, ctx: AppContext, h: Http) {
  const { store } = ctx;
  const { requireAuth, bizFor, ownPost } = h;
  // Learning loop: performance metrics per published post (manual entry until social APIs connect).
  app.put("/posts/:pid/metrics", requireAuth, async (req: AuthedRequest, res) => {
    const p = await ownPost(req, res); if (!p) return;
    if (p.status !== "published") return void res.status(409).json({ error: "not_published", status: p.status });
    const parsed = postMetrics.safeParse(req.body);
    if (!parsed.success) return void res.status(400).json({ error: "invalid_input", issues: parsed.error.issues });
    await store.saveMetrics(p.id, p.businessId, parsed.data);
    res.json(await store.getMetrics(p.id));
  });
  app.get("/posts/:pid/metrics", requireAuth, async (req: AuthedRequest, res) => {
    const p = await ownPost(req, res); if (!p) return;
    const m = await store.getMetrics(p.id);
    if (!m) return void res.status(404).json({ error: "not_found" });
    res.json(m);
  });
  app.get("/businesses/:id/insights", requireAuth, async (req: AuthedRequest, res) => {
    const b = await bizFor(req, res); if (!b) return;
    const top = await store.topPosts(b.id, 5);
    res.json({
      measuredPosts: top.length,
      topPosts: top.map((t) => ({ postId: t.post.id, request: t.post.request, channel: t.post.channel, externalUrl: t.post.externalUrl, metrics: t.metrics })),
    });
  });
}
