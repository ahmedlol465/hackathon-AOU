import type { Store } from "../../storage/contracts.js";
import { selectRepository } from "../../storage/select-repository.js";
export const createBusinessRepository = (store: Store) => selectRepository(store, [
  "getBusiness", "setAutoPublish", "setCountry", "createBusiness", "listBusinesses", "createSession", "getSession", "saveSession", "getProfile", "saveProfile", "getGraph", "saveGraph", "getStrategy",
]);
export type BusinessRepository = ReturnType<typeof createBusinessRepository>;
