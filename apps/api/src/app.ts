import express from "express";
import { DbBlobs } from "./providers/blobs.js";
import type { AppContext } from "./http/context.js";
import { registerModules } from "./modules/register.js";
import { errorHandler } from "./http/route.js";
import { createMailer } from "./lib/mailer.js";
import { sourceExtractorFromEnv } from "./modules/posts/ai/generation/source-extractor.js";

export type AppDependencies = Omit<AppContext, "blobs" | "publishers" | "mailer" | "meta"> & Partial<Pick<AppContext, "blobs" | "publishers" | "mailer" | "meta">>;

/** Transport composition only. Module factories own their repository/service/router wiring. */
export function createApp({ blobs = new DbBlobs(), publishers = new Map(), mailer, meta = null, sourceExtractor = sourceExtractorFromEnv(), ...dependencies }: AppDependencies) {
  const context: AppContext = { ...dependencies, blobs, publishers, sourceExtractor, mailer: mailer ?? createMailer(dependencies.config.smtp), meta };
  const app = express();
  // Only when the deployment says how many proxies stand in front: the client address is what the
  // per-address limits are counted on, and behind a proxy the socket address is the proxy.
  if (dependencies.config.trustProxy) app.set("trust proxy", dependencies.config.trustProxy);
  app.use(express.json({ limit: "100kb" }));
  app.get("/health", (_req, res) => void res.json({ status: "ok" }));
  registerModules(app, context);
  app.use(errorHandler);
  return app;
}
