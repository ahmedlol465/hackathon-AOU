import { Router } from "express";
import { postContent, postRequest, regenerateInput, sourceInput } from "@aou/shared";
import { input, owner, route } from "../../http/route.js";
import type { PostsService } from "./posts.service.js";
export function createPostsRouter(service: PostsService) {
  const router = Router();
  router.post("/businesses/:id/posts", route(async (req, res) => res.status(202).json(await service.request(owner(req), String(req.params.id), input(postRequest, req.body)))));
  router.post("/businesses/:id/sources", route(async (req, res) => res.status(201).json(await service.saveSource(owner(req), String(req.params.id), input(sourceInput, req.body)))));
  router.get("/businesses/:id/posts", route(async (req, res) => res.json(await service.list(owner(req), String(req.params.id)))));
  router.get("/businesses/:id/posts/observation", route(async (req, res) => res.json(await service.observation(owner(req), String(req.params.id)))));
  router.post("/businesses/:id/posts/observed", route(async (req, res) => res.status(202).json(await service.observed(owner(req), String(req.params.id)))));
  router.get("/posts/:pid", route(async (req, res) => res.json(await service.get(owner(req), String(req.params.pid)))));
  router.get("/posts/:pid/generations", route(async (req, res) => res.json(await service.history(owner(req), String(req.params.pid)))));
  for (const [path, status] of [["approve", "approved"], ["reject", "rejected"]] as const) router.post(`/posts/:pid/${path}`, route(async (req, res) => res.json(await service.review(owner(req), String(req.params.pid), status))));
  router.post("/posts/:pid/retry", route(async (req, res) => res.status(202).json(await service.retry(owner(req), String(req.params.pid)))));
  router.put("/posts/:pid/content", route(async (req, res) => res.json(await service.edit(owner(req), String(req.params.pid), input(postContent, req.body)))));
  router.post("/posts/:pid/regenerate", route(async (req, res) => res.status(202).json(await service.regenerate(owner(req), String(req.params.pid), input(regenerateInput, req.body).feedback))));
  return router;
}
