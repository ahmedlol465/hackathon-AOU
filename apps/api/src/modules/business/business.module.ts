import type { AppContext } from "../../http/context.js";
import { createBusinessRepository } from "./business.repository.js";
import { createBusinessService } from "./business.service.js";
import { createBusinessRouter } from "./business.router.js";
export function createBusinessModule({ store, llm }: Pick<AppContext, "store" | "llm">) {
  return createBusinessRouter(createBusinessService(createBusinessRepository(store), llm));
}
