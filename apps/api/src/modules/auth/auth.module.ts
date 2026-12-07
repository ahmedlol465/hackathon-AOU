import jwt from "jsonwebtoken";
import type { RequestHandler } from "express";
import type { AppContext } from "../../http/context.js";
import type { AuthedRequest } from "../../http/route.js";
import { DEFAULT_RATE_LIMITS } from "../../lib/config.js";
import { createRateLimiter, rateLimit } from "../../http/rate-limit.js";
import { createAuthRepository } from "./auth.repository.js";
import { createAuthRouter } from "./auth.router.js";
import { createAuthService } from "./auth.service.js";

export function createAuthModule({ store, config }: Pick<AppContext, "store" | "config">) {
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
  const router = createAuthRouter(createAuthService(createAuthRepository(store), sign), {
    login: rateLimit(createRateLimiter(loginRule)),
    register: rateLimit(createRateLimiter(registerRule)),
  });
  return { router, authenticate };
}
