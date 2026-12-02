import type { Express } from "express";
import { postContent, postRequest } from "@aou/shared";
import type { AppContext } from "../http/context.js";
import type { Http } from "../http/helpers.js";
import type { AuthedRequest } from "../http/helpers.js";

export function postRoutes(app: Express, ctx: AppContext, h: Http) {
  const { store, queue } = ctx;
  const { requireAuth, bizFor, ownPost } = h;
  app.post("/businesses/:id/posts", requireAuth, async (req: AuthedRequest, res) => {
    const b = await bizFor(req, res); if (!b) return;
    const parsed = postRequest.safeParse(req.body);
    if (!parsed.success) return void res.status(400).json({ error: "invalid_input" });
    const st = await store.getStrategy(b.id);
    if (st?.status !== "approved" || !(await store.getProfile(b.id))) return void res.status(409).json({ error: "strategy_not_approved" });
    // Channels come from the LLM, so casing varies ("Instagram"); match case-insensitively and store the canonical form.
    const wanted = parsed.data.channel?.toLowerCase();
    const canonical = wanted ? st.strategy.channels.find((c) => c.toLowerCase() === wanted) : null;
    if (wanted && !canonical) return void res.status(400).json({ error: "unknown_channel" });
    const post = await store.createPost(b.id, parsed.data.request, canonical ?? null, parsed.data.publishAt ?? null);
    await queue.enqueue(post.id);
    res.status(202).json(post);
  });

  app.get("/businesses/:id/posts", requireAuth, async (req: AuthedRequest, res) => {
    const b = await bizFor(req, res); if (!b) return;
    res.json(await store.listPosts(b.id));
  });

  app.get("/posts/:pid", requireAuth, async (req: AuthedRequest, res) => {
    const p = await ownPost(req, res); if (p) res.json(p);
  });
  for (const [path, status] of [["approve", "approved"], ["reject", "rejected"]] as const) {
    app.post(`/posts/:pid/${path}`, requireAuth, async (req: AuthedRequest, res) => {
      const p = await ownPost(req, res); if (!p) return;
      if (p.status !== "draft_ready") return void res.status(409).json({ error: "not_reviewable", status: p.status });
      await store.updatePost(p.id, { status });
      res.json({ ...p, status });
    });
  }
  app.post("/posts/:pid/retry", requireAuth, async (req: AuthedRequest, res) => {
    const p = await ownPost(req, res); if (!p) return;
    if (p.status !== "failed") return void res.status(409).json({ error: "not_failed" });
    await store.updatePost(p.id, { status: "queued", error: null });
    await queue.enqueue(p.id);
    res.status(202).json({ ...p, status: "queued", error: null });
  });

  // Manual edit of the draft text (headline, body, hashtags, image prompt) while it awaits review.
  app.put("/posts/:pid/content", requireAuth, async (req: AuthedRequest, res) => {
    const p = await ownPost(req, res); if (!p) return;
    if (p.status !== "draft_ready") return void res.status(409).json({ error: "not_reviewable", status: p.status });
    const parsed = postContent.safeParse(req.body);
    if (!parsed.success) return void res.status(400).json({ error: "invalid_input" });
    await store.updatePost(p.id, { content: parsed.data });
    res.json({ ...p, content: parsed.data });
  });

  // Regenerate: throw the draft away and run the agent pipeline again from the same request.
  app.post("/posts/:pid/regenerate", requireAuth, async (req: AuthedRequest, res) => {
    const p = await ownPost(req, res); if (!p) return;
    if (p.status !== "draft_ready" && p.status !== "rejected") return void res.status(409).json({ error: "not_reviewable", status: p.status });
    const reset = { status: "queued" as const, research: null, content: null, firstDraft: null, personaNotes: null, error: null };
    await store.updatePost(p.id, reset);
    await queue.enqueue(p.id);
    res.status(202).json({ ...p, ...reset });
  });
}
