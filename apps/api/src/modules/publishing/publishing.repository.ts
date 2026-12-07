import type { Store } from "../../storage/contracts.js";
import { selectRepository } from "../../storage/select-repository.js";
export const createPublishingRepository = (store: Store) => selectRepository(store, ["getBusiness", "getPost", "getStrategy", "listImages", "getImage", "updatePost"]);
export type PublishingRepository = ReturnType<typeof createPublishingRepository>;
