import { Router, type RequestHandler } from "express";
import { forgotPasswordInput, loginInput, registerInput, resetPasswordInput, verifyEmailInput } from "@aou/shared";
import { input, owner, route } from "../../http/route.js";
import type { AuthService } from "./auth.service.js";

/** Routes reachable without a token. `limiters` counts per client IP. */
export function createAuthRouter(service: AuthService, limiters: { login: RequestHandler; register: RequestHandler; sensitive: RequestHandler }) {
  const router = Router();
  router.post("/auth/register", limiters.register, route(async (req, res) => res.status(201).json(await service.register(input(registerInput, req.body)))));
  // The address travels with the attempt, so the service can count this account's failures from it.
  router.post("/auth/login", limiters.login, route(async (req, res) => res.json(await service.login(input(loginInput, req.body), { ip: req.ip }))));
  router.post("/auth/forgot-password", limiters.sensitive, route(async (req, res) => res.status(202).json(await service.forgotPassword(input(forgotPasswordInput, req.body)))));
  router.post("/auth/reset-password", limiters.sensitive, route(async (req, res) => res.json(await service.resetPassword(input(resetPasswordInput, req.body)))));
  router.post("/auth/verify-email", limiters.sensitive, route(async (req, res) => res.json(await service.verifyEmail(input(verifyEmailInput, req.body).token))));
  return router;
}

/** Routes that need the signed-in user; mounted after the auth gate. */
export function createAccountRouter(service: AuthService) {
  const router = Router();
  router.get("/auth/me", route(async (req, res) => res.json(await service.account(owner(req)))));
  router.post("/auth/verify-email/resend", route(async (req, res) => res.json(await service.resendVerification(owner(req)))));
  return router;
}
