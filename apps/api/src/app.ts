import express, { type NextFunction, type Request, type Response } from "express";
import jwt from "jsonwebtoken";
import { businessInput, loginInput, registerInput } from "@aou/shared";
import type { Config } from "./lib/config.js";
import { hashPassword, verifyPassword } from "./lib/password.js";
import type { Store } from "./store.js";

type AuthedRequest = Request & { userId?: string };

export function createApp(store: Store, config: Config) {
  const app = express();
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

  return app;
}
