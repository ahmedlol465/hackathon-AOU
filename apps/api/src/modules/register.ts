import type { Express } from "express";
import type { AppContext } from "../http/context.js";
import { createAuthModule } from "./auth/auth.module.js";
import { createBusinessModule } from "./business/business.module.js";
import { createPlanningModule } from "./planning/planning.module.js";
import { createPostsModule } from "./posts/posts.module.js";
import { createMediaModule, createPublicMediaModule } from "./media/media.module.js";
import { createPublishingModule } from "./publishing/publishing.module.js";
import { createLearningModule } from "./learning/learning.module.js";
import { createUsageModule } from "./usage/usage.module.js";
import { createIntegrationsCallbackModule, createIntegrationsModule } from "./integrations/integrations.module.js";
import { createOpsModule } from "./ops/ops.module.js";

export function registerModules(app: Express, context: AppContext) {
  const auth = createAuthModule(context);
  app.use(auth.router);
  app.use(createPublicMediaModule(context)); // signed public image links, before the auth gate
  app.use(createIntegrationsCallbackModule(context)); // Facebook redirects the browser here
  app.use(createOpsModule(context)); // the host's cron job: shared secret, no session
  app.use(auth.authenticate);
  app.use(auth.authedRouter);
  for (const module of [createBusinessModule, createPlanningModule, createPostsModule, createMediaModule, createPublishingModule, createLearningModule, createUsageModule, createIntegrationsModule]) app.use(module(context));
}
