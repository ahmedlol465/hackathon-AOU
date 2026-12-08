import { Router } from "express";
import { calendarRequest, entryPatch, newEntryInput, strategy as strategySchema } from "@aou/shared";
import { input, owner, route } from "../../http/route.js";
import type { PlanningService } from "./planning.service.js";
export function createPlanningRouter(service: PlanningService) {
  const router = Router();
  router.post("/businesses/:id/strategy", route(async (req, res) => res.status(201).json(await service.makeStrategy(owner(req), String(req.params.id)))));
  router.get("/businesses/:id/strategy", route(async (req, res) => res.json(await service.strategy(owner(req), String(req.params.id)))));
  router.put("/businesses/:id/strategy", route(async (req, res) => res.json(await service.updateStrategy(owner(req), String(req.params.id), input(strategySchema, req.body)))));
  router.post("/businesses/:id/strategy/approve", route(async (req, res) => res.json(await service.approveStrategy(owner(req), String(req.params.id)))));
  router.post("/businesses/:id/calendar", route(async (req, res) => res.status(201).json(await service.makeCalendar(owner(req), String(req.params.id), input(calendarRequest, req.body)))));
  router.get("/businesses/:id/calendar", route(async (req, res) => res.json(await service.calendar(owner(req), String(req.params.id)))));
  router.patch("/calendar/:entryId", route(async (req, res) => res.json(await service.editEntry(owner(req), String(req.params.entryId), input(entryPatch, req.body)))));
  router.post("/businesses/:id/calendar/entries", route(async (req, res) => res.status(201).json(await service.addEntry(owner(req), String(req.params.id), input(newEntryInput, req.body)))));
  router.delete("/calendar/:entryId", route(async (req, res) => res.json(await service.deleteEntry(owner(req), String(req.params.entryId)))));
  router.post("/businesses/:id/calendar/approve", route(async (req, res) => res.json(await service.approveCalendar(owner(req), String(req.params.id)))));
  return router;
}
