import type { AppContext } from "../../http/context.js";
import { createPlanningRepository } from "./planning.repository.js";
import { createPlanningService } from "./planning.service.js";
import { createPlanningRouter } from "./planning.router.js";
import { evidenceCollectorFromEnv } from "../posts/ai/generation/evidence.js";
export function createPlanningModule({ store, llm }: Pick<AppContext, "store" | "llm">) {
  return createPlanningRouter(createPlanningService(createPlanningRepository(store), llm, evidenceCollectorFromEnv()));
}
