import type { AppContext } from "../../http/context.js";
import { createPublishingRepository } from "./publishing.repository.js";
import { createPublishingService } from "./publishing.service.js";
import { createPublishingRouter } from "./publishing.router.js";
export function createPublishingModule({ store, blobs, publishers }: Pick<AppContext, "store" | "blobs" | "publishers">) {
  return createPublishingRouter(createPublishingService(createPublishingRepository(store), blobs, publishers));
}
