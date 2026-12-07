import { Router } from "express";
import { owner, route } from "../../http/route.js";
import type { UsageService } from "./usage.service.js";
export function createUsageRouter(service: UsageService) {
  const router = Router();
  // Scoped to the caller's own businesses: usage is a per-tenant number now, not a global one.
  router.get("/usage", route(async (req, res) => res.json(await service.summary(owner(req)))));
  router.get("/businesses/:id/usage", route(async (req, res) => res.json(await service.summary(owner(req), String(req.params.id)))));
  return router;
}
