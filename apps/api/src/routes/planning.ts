import type { Express } from "express";
import { calendarRequest, entryPatch } from "@aou/shared";
import { addDays, generateCalendar, generateStrategy } from "../planning.js";
import type { AppContext } from "../http/context.js";
import type { Http } from "../http/helpers.js";
import type { AuthedRequest } from "../http/helpers.js";

export function planningRoutes(app: Express, ctx: AppContext, h: Http) {
  const { store, llm } = ctx;
  const { requireAuth, ownBusiness, bizFor, isUuid, llmError } = h;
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
}
