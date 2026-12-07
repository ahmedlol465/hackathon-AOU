import type { Store } from "../../storage/contracts.js";
import { selectRepository } from "../../storage/select-repository.js";
export const createUsageRepository = (store: Store) => selectRepository(store, ["listUsage"]);
export type UsageRepository = ReturnType<typeof createUsageRepository>;
