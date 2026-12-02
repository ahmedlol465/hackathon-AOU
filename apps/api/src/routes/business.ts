import type { Express } from "express";
import { answerInput, businessInput } from "@aou/shared";
import { buildInterviewGraph } from "../interview/graph.js";
import { buildGraph } from "../graph/build.js";
import type { AppContext } from "../http/context.js";
import type { Http } from "../http/helpers.js";
import type { AuthedRequest } from "../http/helpers.js";

export function businessRoutes(app: Express, ctx: AppContext, h: Http) {
  const { store, llm } = ctx;
  const { requireAuth, ownBusiness, isUuid, llmError } = h;
  const graph = buildInterviewGraph(llm);
  app.post("/businesses", requireAuth, async (req: AuthedRequest, res) => {
    const parsed = businessInput.safeParse(req.body);
    if (!parsed.success) return void res.status(400).json({ error: "invalid_input", issues: parsed.error.issues });
    res.status(201).json(await store.createBusiness(req.userId!, parsed.data));
  });

  app.get("/businesses", requireAuth, async (req: AuthedRequest, res) => {
    res.json(await store.listBusinesses(req.userId!));
  });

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
        await store.saveGraph(b.id, buildGraph(b, out.profile));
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

  // The business knowledge graph. Built when the interview finishes; older profiles are backfilled on first read.
  app.get("/businesses/:id/graph", requireAuth, async (req: AuthedRequest, res) => {
    const id = String(req.params.id);
    const b = isUuid(id) ? await ownBusiness(req, id) : null;
    if (!b) return void res.status(404).json({ error: "not_found" });
    let g = await store.getGraph(b.id);
    if (!g) {
      const p = await store.getProfile(b.id);
      if (!p) return void res.status(404).json({ error: "no_graph" });
      g = buildGraph(b, p);
      await store.saveGraph(b.id, g);
    }
    res.json(g);
  });
}
