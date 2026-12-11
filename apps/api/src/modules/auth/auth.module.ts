import jwt from "jsonwebtoken";
import type { RequestHandler } from "express";
import type { AppContext } from "../../http/context.js";
import type { AuthedRequest } from "../../http/route.js";
import { DEFAULT_ACCOUNT_LOCK, DEFAULT_RATE_LIMITS } from "../../lib/config.js";
import { createRateLimiter, rateLimit } from "../../http/rate-limit.js";
import { createAuthRepository } from "./auth.repository.js";
import { createAccountRouter, createAuthRouter } from "./auth.router.js";
import { createAuthService } from "./auth.service.js";
import { createLoginGuard } from "./login-guard.js";

export function createAuthModule({ store, config, mailer }: Pick<AppContext, "store" | "config" | "mailer">) {
  const sign = (id: string) => jwt.sign({ sub: id }, config.jwtSecret, { expiresIn: "7d" });
  const authenticate: RequestHandler = (req: AuthedRequest, res, next) => {
    const header = req.header("authorization");
    if (!header?.startsWith("Bearer ")) return void res.status(401).json({ error: "unauthorized" });
    try {
      const payload = jwt.verify(header.slice(7), config.jwtSecret) as jwt.JwtPayload;
      if (typeof payload.sub !== "string" || !payload.sub) throw new Error("Missing subject");
      req.userId = payload.sub;
      next();
    } catch { res.status(401).json({ error: "unauthorized" }); }
  };
  const loginRule = config.rateLimits?.login ?? DEFAULT_RATE_LIMITS.login;
  const registerRule = config.rateLimits?.register ?? DEFAULT_RATE_LIMITS.register;
  const accountRule = config.rateLimits?.account ?? DEFAULT_ACCOUNT_LOCK;
  const pairRule = config.rateLimits?.pair ?? DEFAULT_RATE_LIMITS.pair;
  const service = createAuthService(createAuthRepository(store), sign, {
    mailer,
    webBaseUrl: config.webBaseUrl,
    guard: createLoginGuard(store, accountRule, { pair: pairRule }),
  });
  const router = createAuthRouter(service, {
    login: rateLimit(createRateLimiter(loginRule, store, { name: "login" })),
    register: rateLimit(createRateLimiter(registerRule, store, { name: "register" })),
    // Its own counter: hammering "forgot password" must not lock anyone out of signing in.
    sensitive: rateLimit(createRateLimiter(loginRule, store, { name: "sensitive" })),
  });
  return { router, authedRouter: createAccountRouter(service), authenticate };
}
