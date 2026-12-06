import type { Store } from "../../storage/contracts.js";
import { selectRepository } from "../../storage/select-repository.js";
export const createMediaRepository = (store: Store) => selectRepository(store, [
  "getBusiness", "getPost", "getProfile", "getImage", "listImages", "createImage", "updateImageData", "setImageStatus",
]);
export type MediaRepository = ReturnType<typeof createMediaRepository>;
