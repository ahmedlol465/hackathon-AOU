import { Router } from "express";
import { loginInput, registerInput } from "@aou/shared";
import { input, route } from "../../http/route.js";
import type { AuthService } from "./auth.service.js";
export function createAuthRouter(service: AuthService) {
  const router = Router();
  router.post("/auth/register", route(async (req, res) => res.status(201).json(await service.register(input(registerInput, req.body)))));
  router.post("/auth/login", route(async (req, res) => res.json(await service.login(input(loginInput, req.body)))));
  return router;
}
