import { Router } from "express";
import { answerInput, brandProfileEdit, businessRegistrationInput } from "@aou/shared";
import { input, owner, route } from "../../http/route.js";
import type { BusinessService } from "./business.service.js";
export function createBusinessRouter(service: BusinessService) {
  const router = Router();
  router.post("/businesses", route(async (req, res) => res.status(201).json(await service.create(owner(req), input(businessRegistrationInput, req.body)))));
  router.get("/businesses", route(async (req, res) => res.json(await service.list(owner(req)))));
  router.post("/businesses/:id/interview", route(async (req, res) => res.status(201).json(await service.startInterview(owner(req), String(req.params.id)))));
  router.post("/interviews/:sid/answer", route(async (req, res) => res.json(await service.answer(owner(req), String(req.params.sid), input(answerInput, req.body).answer))));
  router.get("/businesses/:id/profile", route(async (req, res) => res.json(await service.profile(owner(req), String(req.params.id)))));
  router.patch("/businesses/:id/profile", route(async (req, res) => res.json(await service.editProfile(owner(req), String(req.params.id), input(brandProfileEdit, req.body)))));
  router.get("/businesses/:id/graph", route(async (req, res) => res.json(await service.graph(owner(req), String(req.params.id)))));
  return router;
}
