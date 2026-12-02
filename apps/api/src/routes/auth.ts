import type { Express } from "express";
import { loginInput, registerInput } from "@aou/shared";
import { hashPassword, verifyPassword } from "../lib/password.js";
import type { AppContext } from "../http/context.js";
import type { Http } from "../http/helpers.js";

export function authRoutes(app: Express, ctx: AppContext, h: Http) {
  const { store } = ctx;
  const { sign } = h;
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
}
