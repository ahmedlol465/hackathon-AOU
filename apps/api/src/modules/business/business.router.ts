import { Router } from "express";
import { answerInput, autoPublishInput, brandProfile, businessRegistrationInput, countryInput } from "@aou/shared";
import { input, owner, route } from "../../http/route.js";
import type { BusinessService } from "./business.service.js";
export function createBusinessRouter(service: BusinessService) {
  const router = Router();
  router.post("/businesses", route(async (req, res) => res.status(201).json(await service.create(owner(req), input(businessRegistrationInput, req.body)))));
  router.get("/businesses", route(async (req, res) => res.json(await service.list(owner(req)))));
  router.post("/businesses/:id/interview", route(async (req, res) => res.status(201).json(await service.startInterview(owner(req), String(req.params.id)))));
  router.post("/interviews/:sid/answer", route(async (req, res) => res.json(await service.answer(owner(req), String(req.params.sid), input(answerInput, req.body).answer))));
  router.put("/businesses/:id/profile", route(async (req, res) => res.json(await service.updateProfile(owner(req), String(req.params.id), input(brandProfile, req.body)))));
  router.put("/businesses/:id/auto-publish", route(async (req, res) => res.json(await service.setAutoPublish(owner(req), String(req.params.id), input(autoPublishInput, req.body).enabled))));
  router.put("/businesses/:id/country", route(async (req, res) => res.json(await service.setCountry(owner(req), String(req.params.id), input(countryInput, req.body).country))));
  router.get("/businesses/:id/profile", route(async (req, res) => res.json(await service.profile(owner(req), String(req.params.id)))));
  router.get("/businesses/:id/graph", route(async (req, res) => res.json(await service.graph(owner(req), String(req.params.id)))));
  return router;
}
