import type { AppContext } from "../../http/context.js";
import { createMediaRepository } from "./media.repository.js";
import { createMediaService } from "./media.service.js";
import { createMediaRouter } from "./media.router.js";
export function createMediaModule({ store, images, blobs }: Pick<AppContext, "store" | "images" | "blobs">) {
  return createMediaRouter(createMediaService(createMediaRepository(store), images, blobs));
}
