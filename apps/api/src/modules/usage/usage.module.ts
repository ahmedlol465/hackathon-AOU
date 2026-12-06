import type { AppContext } from "../../http/context.js";
import { createUsageRepository } from "./usage.repository.js";
import { createUsageService } from "./usage.service.js";
import { createUsageRouter } from "./usage.router.js";
export function createUsageModule({ store }: Pick<AppContext, "store">) {
  return createUsageRouter(createUsageService(createUsageRepository(store)));
}
