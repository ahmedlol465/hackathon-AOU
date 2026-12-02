import express from "express";
import type { Config } from "./lib/config.js";
import type { ImageProvider } from "./images.js";
import type { LLMProvider } from "./llm.js";
import { DbBlobs, type ImageBlobs } from "./media.js";
import type { Publisher } from "./publishers.js";
import type { PostQueue } from "./queue.js";
import type { Store } from "./store.js";
import type { AppContext } from "./http/context.js";
import { createHttp } from "./http/helpers.js";
import { authRoutes } from "./routes/auth.js";
import { businessRoutes } from "./routes/business.js";
import { planningRoutes } from "./routes/planning.js";
import { postRoutes } from "./routes/posts.js";
import { mediaRoutes } from "./routes/media.js";
import { publishingRoutes } from "./routes/publishing.js";
import { learningRoutes } from "./routes/learning.js";
import { usageRoutes } from "./routes/usage.js";

/** Composition root of the HTTP layer: builds the shared helpers and mounts one module per feature. */
export function createApp(store: Store, config: Config, llm: LLMProvider, queue: PostQueue, images: ImageProvider, blobs: ImageBlobs = new DbBlobs(), publishers: Map<string, Publisher> = new Map()) {
  const ctx: AppContext = { store, config, llm, queue, images, blobs, publishers };
  const http = createHttp(ctx);
  const app = express();
  app.use(express.json({ limit: "100kb" }));
  app.get("/health", (_req, res) => void res.json({ status: "ok" }));

  for (const mount of [authRoutes, businessRoutes, planningRoutes, postRoutes, mediaRoutes, publishingRoutes, learningRoutes, usageRoutes]) mount(app, ctx, http);
  return app;
}
