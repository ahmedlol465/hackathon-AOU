import express from "express";
import { DbBlobs } from "./providers/blobs.js";
import type { AppContext } from "./http/context.js";
import { registerModules } from "./modules/register.js";
import { errorHandler } from "./http/route.js";

export type AppDependencies = Omit<AppContext, "blobs" | "publishers"> & Partial<Pick<AppContext, "blobs" | "publishers">>;

/** Transport composition only. Module factories own their repository/service/router wiring. */
export function createApp({ blobs = new DbBlobs(), publishers = new Map(), ...dependencies }: AppDependencies) {
  const context: AppContext = { ...dependencies, blobs, publishers };
  const app = express();
  app.use(express.json({ limit: "100kb" }));
  app.get("/health", (_req, res) => void res.json({ status: "ok" }));
  registerModules(app, context);
  app.use(errorHandler);
  return app;
}
