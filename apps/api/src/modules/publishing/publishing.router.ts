import { Router } from "express";
import { owner, route } from "../../http/route.js";
import type { PublishingService } from "./publishing.service.js";
export function createPublishingRouter(service: PublishingService) {
  const router = Router();
  router.post("/posts/:pid/publish", route(async (req, res) => res.json(await service.publish(owner(req), String(req.params.pid)))));
  router.get("/posts/:pid/export", route(async (req, res) => {
    const bundle = await service.export(owner(req), String(req.params.pid));
    res.type("application/zip").set("content-disposition", `attachment; filename="${bundle.filename}"`).send(bundle.data);
  }));
  return router;
}
