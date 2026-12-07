import type { Store } from "../../storage/contracts.js";
import { selectRepository } from "../../storage/select-repository.js";
export const createPublicMediaRepository = (store: Store) => selectRepository(store, ["getImage"]);
export type PublicMediaRepository = ReturnType<typeof createPublicMediaRepository>;
