import type { NextFunction, Request, Response } from "express";
import jwt from "jsonwebtoken";
import type { AppContext } from "./context.js";

export type AuthedRequest = Request & { userId?: string };

/** Request helpers shared by the route modules: auth, ownership checks and error mapping. */
export function createHttp({ store, config }: AppContext) {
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

  const isUuid = (s: string) => /^[0-9a-f-]{36}$/i.test(s);

  const ownBusiness = async (req: AuthedRequest, id: string) => {
    const b = await store.getBusiness(id);
    return b && b.ownerId === req.userId ? b : null;
  };
  const bizFor = async (req: AuthedRequest, res: Response) => {
    const id = String(req.params.id);
    const b = isUuid(id) ? await ownBusiness(req, id) : null;
    if (!b) res.status(404).json({ error: "not_found" });
    return b;
  };
  const ownPost = async (req: AuthedRequest, res: Response) => {
    const id = String(req.params.pid);
    const p = isUuid(id) ? await store.getPost(id) : null;
    const b = p ? await ownBusiness(req, p.businessId) : null;
    if (!p || !b) { res.status(404).json({ error: "not_found" }); return null; }
    return p;
  };
  const ownImage = async (req: AuthedRequest, res: Response) => {
    const id = String(req.params.iid);
    const x = isUuid(id) ? await store.getImage(id) : null;
    const p = x ? await store.getPost(x.image.postId) : null;
    const b = p ? await ownBusiness(req, p.businessId) : null;
    if (!x || !b) { res.status(404).json({ error: "not_found" }); return null; }
    return x;
  };

  const llmError = (res: Response, e: unknown) => {
    console.error("llm route error", (e as Error).message);
    if ((e as Error).message === "LLM_API_KEY not set") { res.status(503).json({ error: "llm_not_configured" }); return; }
    res.status(502).json({ error: "llm_failed" });
  };

  return { sign, requireAuth, isUuid, ownBusiness, bizFor, ownPost, ownImage, llmError };
}
export type Http = ReturnType<typeof createHttp>;
