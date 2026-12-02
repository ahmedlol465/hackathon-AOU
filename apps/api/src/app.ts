import express, { type NextFunction, type Request, type Response } from "express";
import jwt from "jsonwebtoken";
import { answerInput, businessInput, calendarRequest, entryPatch, postMetrics, postRequest, loginInput, registerInput } from "@aou/shared";
import { addDays, generateCalendar, generateStrategy } from "./planning.js";
import type { Config } from "./lib/config.js";
import { hashPassword, verifyPassword } from "./lib/password.js";
import { buildInterviewGraph } from "./interview/graph.js";
import type { LLMProvider } from "./llm.js";
import { brandImagePrompt, type ImageProvider } from "./images.js";
import { DbBlobs, extForMime, type ImageBlobs } from "./media.js";
import { ManualPublisher, type Publisher } from "./publishers.js";
import type { PostQueue } from "./queue.js";
import type { Store } from "./store.js";
import { buildZip, type ZipEntry } from "./lib/zip.js";

type AuthedRequest = Request & { userId?: string };

export function createApp(store: Store, config: Config, llm: LLMProvider, queue: PostQueue, images: ImageProvider, blobs: ImageBlobs = new DbBlobs(), publishers: Map<string, Publisher> = new Map()) {
  const app = express();
  const graph = buildInterviewGraph(llm);
  app.use(express.json({ limit: "100kb" }));

  const sign = (userId: string) => jwt.sign({ sub: userId }, config.jwtSecret, { expiresIn: "7d" });
  const requireAuth = (req: AuthedRequest, res: Response, next: NextFunction) => {
    const h = req.header("authorization");
    if (!h?.startsWith("Bearer ")) return void res.status(401).json({ error: "unauthorized" });
    try {
      const p = jwt.verify(h.slice(7), config.jwtSecret) as jwt.JwtPayload;
      req.userId = String(p.sub);
      next();
    } catch {
      res.status(401).json({ error: "unauthorized" });
    }
  };

  app.get("/health", (_req, res) => void res.json({ status: "ok" }));

  app.post("/auth/register", async (req, res) => {
    const parsed = registerInput.safeParse(req.body);
    if (!parsed.success) return void res.status(400).json({ error: "invalid_input", issues: parsed.error.issues });
    const user = await store.createUser({
      email: parsed.data.email, name: parsed.data.name, passwordHash: await hashPassword(parsed.data.password),
    });
    if (!user) return void res.status(409).json({ error: "email_taken" });
    res.status(201).json({ token: sign(user.id), user: { id: user.id, email: user.email, name: user.name } });
  });

  app.post("/auth/login", async (req, res) => {
    const parsed = loginInput.safeParse(req.body);
    if (!parsed.success) return void res.status(400).json({ error: "invalid_input" });
    const user = await store.findUserByEmail(parsed.data.email);
    if (!user || !(await verifyPassword(parsed.data.password, user.passwordHash)))
      return void res.status(401).json({ error: "invalid_credentials" });
    res.json({ token: sign(user.id), user: { id: user.id, email: user.email, name: user.name } });
  });

  app.post("/businesses", requireAuth, async (req: AuthedRequest, res) => {
    const parsed = businessInput.safeParse(req.body);
    if (!parsed.success) return void res.status(400).json({ error: "invalid_input", issues: parsed.error.issues });
    res.status(201).json(await store.createBusiness(req.userId!, parsed.data));
  });

  app.get("/businesses", requireAuth, async (req: AuthedRequest, res) => {
    res.json(await store.listBusinesses(req.userId!));
  });

  const ownBusiness = async (req: AuthedRequest, id: string) => {
    const b = await store.getBusiness(id);
    return b && b.ownerId === req.userId ? b : null;
  };
  const isUuid = (s: string) => /^[0-9a-f-]{36}$/i.test(s);
  const llmError = (res: Response, e: unknown) => {
    console.error("llm route error", (e as Error).message);
    if ((e as Error).message === "LLM_API_KEY not set") { res.status(503).json({ error: "llm_not_configured" }); return; }
    res.status(502).json({ error: "llm_failed" });
  };

  app.post("/businesses/:id/interview", requireAuth, async (req: AuthedRequest, res) => {
    const id = String(req.params.id);
    const b = isUuid(id) ? await ownBusiness(req, id) : null;
    if (!b) return void res.status(404).json({ error: "not_found" });
    try {
      const out = await graph.invoke({ business: b, transcript: [], nextQuestion: null, profile: null });
      const transcript = [{ role: "assistant" as const, content: out.nextQuestion! }];
      const s = await store.createSession(b.id, transcript);
      res.status(201).json({ sessionId: s.id, question: out.nextQuestion });
    } catch (e) { llmError(res, e); }
  });

  app.post("/interviews/:sid/answer", requireAuth, async (req: AuthedRequest, res) => {
    const parsed = answerInput.safeParse(req.body);
    if (!parsed.success) return void res.status(400).json({ error: "invalid_input" });
    const sid = String(req.params.sid);
    const s = isUuid(sid) ? await store.getSession(sid) : null;
    const b = s ? await ownBusiness(req, s.businessId) : null;
    if (!s || !b) return void res.status(404).json({ error: "not_found" });
    if (s.status === "done") return void res.status(409).json({ error: "interview_done" });
    const transcript = [...s.transcript, { role: "user" as const, content: parsed.data.answer }];
    try {
      const out = await graph.invoke({ business: b, transcript, nextQuestion: null, profile: null });
      if (out.profile) {
        await store.saveProfile(b.id, out.profile);
        await store.saveSession(s.id, transcript, "done");
        return void res.json({ done: true, profile: out.profile });
      }
      transcript.push({ role: "assistant", content: out.nextQuestion! });
      await store.saveSession(s.id, transcript, "active");
      res.json({ done: false, question: out.nextQuestion });
    } catch (e) { llmError(res, e); }
  });

  app.get("/businesses/:id/profile", requireAuth, async (req: AuthedRequest, res) => {
    const id = String(req.params.id);
    const b = isUuid(id) ? await ownBusiness(req, id) : null;
    if (!b) return void res.status(404).json({ error: "not_found" });
    const p = await store.getProfile(b.id);
    if (!p) return void res.status(404).json({ error: "no_profile" });
    res.json(p);
  });

  const bizFor = async (req: AuthedRequest, res: Response) => {
    const id = String(req.params.id);
    const b = isUuid(id) ? await ownBusiness(req, id) : null;
    if (!b) res.status(404).json({ error: "not_found" });
    return b;
  };

  app.post("/businesses/:id/strategy", requireAuth, async (req: AuthedRequest, res) => {
    const b = await bizFor(req, res); if (!b) return;
    const profile = await store.getProfile(b.id);
    if (!profile) return void res.status(409).json({ error: "interview_required" });
    if ((await store.getStrategy(b.id))?.status === "approved") return void res.status(409).json({ error: "strategy_approved" });
    try {
      const s = await generateStrategy(llm, b, profile);
      await store.saveStrategy(b.id, s, "draft");
      res.status(201).json({ strategy: s, status: "draft" });
    } catch (e) { llmError(res, e); }
  });

  app.get("/businesses/:id/strategy", requireAuth, async (req: AuthedRequest, res) => {
    const b = await bizFor(req, res); if (!b) return;
    const s = await store.getStrategy(b.id);
    if (!s) return void res.status(404).json({ error: "no_strategy" });
    res.json(s);
  });

  app.post("/businesses/:id/strategy/approve", requireAuth, async (req: AuthedRequest, res) => {
    const b = await bizFor(req, res); if (!b) return;
    const s = await store.getStrategy(b.id);
    if (!s) return void res.status(404).json({ error: "no_strategy" });
    await store.saveStrategy(b.id, s.strategy, "approved");
    res.json({ strategy: s.strategy, status: "approved" });
  });

  app.post("/businesses/:id/calendar", requireAuth, async (req: AuthedRequest, res) => {
    const b = await bizFor(req, res); if (!b) return;
    const parsed = calendarRequest.safeParse(req.body);
    if (!parsed.success) return void res.status(400).json({ error: "invalid_input" });
    try { addDays(parsed.data.startDate, 0); } catch { return void res.status(400).json({ error: "invalid_input" }); }
    const s = await store.getStrategy(b.id);
    if (s?.status !== "approved") return void res.status(409).json({ error: "strategy_not_approved" });
    if ((await store.listCalendar(b.id)).some((e) => e.status === "approved")) return void res.status(409).json({ error: "calendar_approved" });
    try {
      const entries = await generateCalendar(llm, b, s.strategy, parsed.data.startDate, parsed.data.weeks);
      res.status(201).json(await store.replaceCalendar(b.id, entries));
    } catch (e) { llmError(res, e); }
  });

  app.get("/businesses/:id/calendar", requireAuth, async (req: AuthedRequest, res) => {
    const b = await bizFor(req, res); if (!b) return;
    res.json(await store.listCalendar(b.id));
  });

  app.patch("/calendar/:entryId", requireAuth, async (req: AuthedRequest, res) => {
    const parsed = entryPatch.safeParse(req.body);
    if (!parsed.success) return void res.status(400).json({ error: "invalid_input" });
    const eid = String(req.params.entryId);
    const e = isUuid(eid) ? await store.getEntry(eid) : null;
    const b = e ? await ownBusiness(req, e.businessId) : null;
    if (!e || !b) return void res.status(404).json({ error: "not_found" });
    if (e.status === "approved") return void res.status(409).json({ error: "entry_approved" });
    const st = await store.getStrategy(b.id);
    if (parsed.data.date) { try { addDays(parsed.data.date, 0); } catch { return void res.status(400).json({ error: "invalid_input" }); } }
    if (parsed.data.channel && !st?.strategy.channels.includes(parsed.data.channel)) return void res.status(400).json({ error: "unknown_channel" });
    if (parsed.data.pillar && !st?.strategy.pillars.some((p) => p.name === parsed.data.pillar)) return void res.status(400).json({ error: "unknown_pillar" });
    res.json(await store.updateEntry(e.id, parsed.data));
  });

  app.post("/businesses/:id/calendar/approve", requireAuth, async (req: AuthedRequest, res) => {
    const b = await bizFor(req, res); if (!b) return;
    const n = await store.approveCalendar(b.id);
    if (n === 0) return void res.status(409).json({ error: "nothing_to_approve" });
    res.json({ approved: n });
  });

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
    const post = await store.createPost(b.id, parsed.data.request, canonical ?? null);
    await queue.enqueue(post.id);
    res.status(202).json(post);
  });

  app.get("/businesses/:id/posts", requireAuth, async (req: AuthedRequest, res) => {
    const b = await bizFor(req, res); if (!b) return;
    res.json(await store.listPosts(b.id));
  });

  const ownPost = async (req: AuthedRequest, res: Response) => {
    const id = String(req.params.pid);
    const p = isUuid(id) ? await store.getPost(id) : null;
    const b = p ? await ownBusiness(req, p.businessId) : null;
    if (!p || !b) { res.status(404).json({ error: "not_found" }); return null; }
    return p;
  };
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

  app.post("/posts/:pid/images", requireAuth, async (req: AuthedRequest, res) => {
    const p = await ownPost(req, res); if (!p) return;
    if (p.status !== "draft_ready" || !p.content) return void res.status(409).json({ error: "post_not_ready" });
    const profile = await store.getProfile(p.businessId);
    if (!profile) return void res.status(409).json({ error: "interview_required" });
    if ((await store.listImages(p.id)).length >= 5) return void res.status(409).json({ error: "image_limit" });
    const prompt = brandImagePrompt(p.content.imagePrompt, profile);
    try {
      const g = await images.generate(prompt);
      const img = await store.createImage(p.id, prompt, g.mime, blobs.keepDbCopy ? g.data : Buffer.alloc(0));
      if (!blobs.keepDbCopy) {
        try {
          await blobs.put(img.id, g.data, extForMime(g.mime));
        } catch {
          // blob write failed: fall back to keeping the bytes in the DB row
          await store.updateImageData(img.id, g.data);
        }
      }
      res.status(201).json(img);
    } catch (e) {
      console.error("image error", (e as Error).message);
      res.status(502).json({ error: "image_failed" });
    }
  });
  app.get("/posts/:pid/images", requireAuth, async (req: AuthedRequest, res) => {
    const p = await ownPost(req, res); if (p) res.json(await store.listImages(p.id));
  });
  const ownImage = async (req: AuthedRequest, res: Response) => {
    const id = String(req.params.iid);
    const x = isUuid(id) ? await store.getImage(id) : null;
    const p = x ? await store.getPost(x.image.postId) : null;
    const b = p ? await ownBusiness(req, p.businessId) : null;
    if (!x || !b) { res.status(404).json({ error: "not_found" }); return null; }
    return x;
  };
  app.get("/images/:iid", requireAuth, async (req: AuthedRequest, res) => {
    const x = await ownImage(req, res); if (!x) return;
    const data = (await blobs.get(x.image.id)) ?? x.data;
    if (!data.length) return void res.status(404).json({ error: "image_data_missing" });
    res.type(x.image.mime).send(data);
  });

  // Publish an approved post: platform adapter when the channel is configured, manual mark otherwise.
  app.post("/posts/:pid/publish", requireAuth, async (req: AuthedRequest, res) => {
    const p = await ownPost(req, res); if (!p) return;
    if (p.status !== "approved") return void res.status(409).json({ error: "not_publishable", status: p.status });
    const st = await store.getStrategy(p.businessId);
    const channel = p.channel ?? st?.strategy.channels[0] ?? "";
    const publisher = publishers.get(channel) ?? new ManualPublisher(channel);
    const approved = (await store.listImages(p.id)).filter((i) => i.status === "approved");
    const imgs = [];
    for (const i of approved) {
      const x = await store.getImage(i.id);
      const data = (await blobs.get(i.id)) ?? x?.data ?? Buffer.alloc(0);
      if (data.length) imgs.push({ data, mime: i.mime });
    }
    try {
      const result = await publisher.publish({ content: p.content!, channel, images: imgs });
      const publishedAt = new Date().toISOString();
      await store.updatePost(p.id, { status: "published", publishedAt, externalUrl: result.externalUrl, error: null });
      res.json({ ...p, status: "published", publishedAt, externalUrl: result.externalUrl, error: null });
    } catch (e) {
      const message = (e as Error).message.slice(0, 300);
      await store.updatePost(p.id, { error: message });
      res.status(502).json({ error: "publish_failed", message });
    }
  });

  // Publish-ready bundle: caption, hashtags, image prompt, metadata and the images as a zip.
  app.get("/posts/:pid/export", requireAuth, async (req: AuthedRequest, res) => {
    const p = await ownPost(req, res); if (!p) return;
    if (!p.content) return void res.status(409).json({ error: "post_not_ready", status: p.status });
    const entries: ZipEntry[] = [
      { name: "caption.txt", data: Buffer.from(`${p.content.headline}\n\n${p.content.body}\n`) },
      { name: "hashtags.txt", data: Buffer.from(`${p.content.hashtags.join(" ")}\n`) },
      { name: "image-prompt.txt", data: Buffer.from(`${p.content.imagePrompt}\n`) },
      { name: "meta.json", data: Buffer.from(JSON.stringify({ id: p.id, businessId: p.businessId, request: p.request, channel: p.channel, status: p.status }, null, 2)) },
    ];
    const imgs = await store.listImages(p.id);
    for (let i = 0; i < imgs.length; i++) {
      const img = imgs[i]!;
      const x = await store.getImage(img.id);
      const data = (await blobs.get(img.id)) ?? x?.data ?? Buffer.alloc(0);
      if (data.length) entries.push({ name: `image-${i + 1}-${img.status}${extForMime(img.mime)}`, data });
    }
    res.type("application/zip")
      .set("content-disposition", `attachment; filename="post-${p.id}.zip"`)
      .send(buildZip(entries));
  });
  for (const [path, status] of [["approve", "approved"], ["reject", "rejected"]] as const) {
    app.post(`/images/:iid/${path}`, requireAuth, async (req: AuthedRequest, res) => {
      const x = await ownImage(req, res); if (!x) return;
      if (x.image.status !== "draft") return void res.status(409).json({ error: "not_reviewable" });
      await store.setImageStatus(x.image.id, status);
      res.json({ ...x.image, status });
    });
  }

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

  // Cost tracking: aggregated LLM usage plus the most recent calls. Any signed-in user can read it (single-tenant MVP).
  app.get("/usage", requireAuth, async (_req: AuthedRequest, res) => {
    const rows = await store.listUsage(1000);
    const byModel: Record<string, { calls: number; promptTokens: number; completionTokens: number; errors: number }> = {};
    for (const r of rows) {
      const m = (byModel[r.model] ??= { calls: 0, promptTokens: 0, completionTokens: 0, errors: 0 });
      m.calls++;
      m.promptTokens += r.promptTokens ?? 0;
      m.completionTokens += r.completionTokens ?? 0;
      if (!r.ok) m.errors++;
    }
    res.json({ calls: rows.length, errors: rows.filter((r) => !r.ok).length, byModel, recent: rows.slice(0, 20) });
  });

  return app;
}
