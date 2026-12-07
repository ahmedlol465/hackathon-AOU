import type { AppContext } from "../../http/context.js";
import { createLearningRepository } from "./learning.repository.js";
import { createLearningService } from "./learning.service.js";
import { createLearningRouter } from "./learning.router.js";
export function createLearningModule({ store }: Pick<AppContext, "store">) {
  return createLearningRouter(createLearningService(createLearningRepository(store)));
}
