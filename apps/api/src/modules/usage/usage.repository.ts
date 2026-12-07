import type { Store } from "../../storage/contracts.js";
import { selectRepository } from "../../storage/select-repository.js";
export const createUsageRepository = (store: Store) => selectRepository(store, ["getBusiness", "listUsage"]);
export type UsageRepository = ReturnType<typeof createUsageRepository>;
