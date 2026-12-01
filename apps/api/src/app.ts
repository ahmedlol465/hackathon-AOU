import express, { type NextFunction, type Request, type Response } from "express";
import jwt from "jsonwebtoken";
import { answerInput, businessInput, loginInput, registerInput } from "@aou/shared";
import type { Config } from "./lib/config.js";
import { hashPassword, verifyPassword } from "./lib/password.js";
import { buildInterviewGraph } from "./interview/graph.js";
import type { LLMProvider } from "./llm.js";
import type { Store } from "./store.js";

type AuthedRequest = Request & { userId?: string };

export function createApp(store: Store, config: Config, llm: LLMProvider) {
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
    console.error("interview error", (e as Error).message);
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

  return app;
}
