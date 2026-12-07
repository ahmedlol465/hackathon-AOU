import type { Store } from "../../storage/contracts.js";
import { selectRepository } from "../../storage/select-repository.js";
export const createMetaRepository = (store: Store) => selectRepository(store, [
  "getBusiness", "saveMetaConnection", "listMetaConnections", "getMetaConnection", "attachMetaConnection", "deleteMetaConnection",
]);
export type MetaRepository = ReturnType<typeof createMetaRepository>;
