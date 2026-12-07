import { Router } from "express";
import { route } from "../../http/route.js";
import type { PublicMediaService } from "./public-media.service.js";

/** Public on purpose: a signed URL is the credential. Mounted before the auth gate. */
export function createPublicMediaRouter(service: PublicMediaService) {
  const router = Router();
  router.get("/public/images/:iid", route(async (req, res) => {
    const file = await service.bytes(String(req.params.iid), String(req.query.sig ?? ""));
    res.type(file.mime).set("cache-control", "public, max-age=86400").send(file.data);
  }));
  return router;
}
