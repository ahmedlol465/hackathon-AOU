import { Router } from "express";
import { connectPageInput } from "@aou/shared";
import { input, owner, route } from "../../http/route.js";
import type { MetaService } from "./meta.service.js";

/** Signed-in routes: start the flow, list pages, link one, unlink, and read what a business has. */
export function createMetaRouter(service: MetaService) {
  const router = Router();
  router.get("/integrations/meta/start", route(async (req, res) => res.json(await service.start(owner(req)))));
  router.get("/integrations/meta/pages", route(async (req, res) => res.json(await service.pages(owner(req)))));
  router.post("/integrations/meta/connections", route(async (req, res) => {
    const body = input(connectPageInput, req.body);
    res.status(201).json(await service.attach(owner(req), body.businessId, body.connectionId));
  }));
  router.delete("/integrations/meta/connections/:cid", route(async (req, res) => res.json(await service.detach(owner(req), String(req.params.cid)))));
  router.get("/businesses/:id/integrations", route(async (req, res) => res.json(await service.forBusiness(owner(req), String(req.params.id)))));
  return router;
}

/** Public: Facebook redirects the browser here, so it carries no bearer token. Mounted before the gate. */
export function createMetaCallbackRouter(service: MetaService) {
  const router = Router();
  router.get("/integrations/meta/callback", route(async (req, res) => {
    if (req.query.error || !req.query.code) return void res.redirect(service.afterCallback("denied"));
    try {
      const result = await service.callback(String(req.query.code), String(req.query.state ?? ""));
      res.redirect(service.afterCallback("connected", result.pages));
    } catch (e) {
      console.error("Facebook connect failed", (e as Error).message);
      res.redirect(service.afterCallback("failed"));
    }
  }));
  return router;
}
