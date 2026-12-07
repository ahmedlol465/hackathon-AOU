import { Router } from "express";
import { postMetrics } from "@aou/shared";
import { input, owner, route } from "../../http/route.js";
import type { LearningService } from "./learning.service.js";
export function createLearningRouter(service: LearningService) {
  const router = Router();
  router.put("/posts/:pid/metrics", route(async (req, res) => res.json(await service.saveMetrics(owner(req), String(req.params.pid), input(postMetrics, req.body)))));
  router.get("/posts/:pid/metrics", route(async (req, res) => res.json(await service.metrics(owner(req), String(req.params.pid)))));
  router.get("/businesses/:id/insights", route(async (req, res) => res.json(await service.insights(owner(req), String(req.params.id)))));
  return router;
}
