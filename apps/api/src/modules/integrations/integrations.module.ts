import type { AppContext } from "../../http/context.js";
import { createMetaRepository } from "./meta.repository.js";
import { createMetaRouter, createMetaCallbackRouter } from "./meta.router.js";
import { createMetaService } from "./meta.service.js";

const build = ({ store, config, meta }: Pick<AppContext, "store" | "config" | "meta">) =>
  createMetaService(createMetaRepository(store), meta, {
    secret: config.jwtSecret,
    webBaseUrl: config.webBaseUrl ?? "http://localhost:5173",
  });

/** Signed-in: connecting and choosing a page. */
export function createIntegrationsModule(context: Pick<AppContext, "store" | "config" | "meta">) {
  return createMetaRouter(build(context));
}

/** Public: the address Facebook redirects back to. */
export function createIntegrationsCallbackModule(context: Pick<AppContext, "store" | "config" | "meta">) {
  return createMetaCallbackRouter(build(context));
}
