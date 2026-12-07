import { Router } from "express";
import { route } from "../../http/route.js";
import type { UsageService } from "./usage.service.js";
export function createUsageRouter(service: UsageService) {
  const router = Router();
  // Preserves the current single-tenant MVP policy: all signed-in users can view usage.
  router.get("/usage", route(async (_req, res) => res.json(await service.summary())));
  return router;
}
