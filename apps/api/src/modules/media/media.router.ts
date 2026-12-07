import { Router } from "express";
import { owner, route } from "../../http/route.js";
import type { MediaService } from "./media.service.js";
export function createMediaRouter(service: MediaService) {
  const router = Router();
  router.post("/posts/:pid/images", route(async (req, res) => res.status(201).json(await service.generate(owner(req), String(req.params.pid)))));
  router.get("/posts/:pid/images", route(async (req, res) => res.json(await service.list(owner(req), String(req.params.pid)))));
  router.get("/images/:iid", route(async (req, res) => { const image = await service.bytes(owner(req), String(req.params.iid)); res.type(image.mime).send(image.data); }));
  for (const [path, status] of [["approve", "approved"], ["reject", "rejected"]] as const) router.post(`/images/:iid/${path}`, route(async (req, res) => res.json(await service.review(owner(req), String(req.params.iid), status))));
  return router;
}
