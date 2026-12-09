import type { AppContext } from "../../http/context.js";
import { createPostsRepository } from "./posts.repository.js";
import { createPostsService } from "./posts.service.js";
import { createPostsRouter } from "./posts.router.js";
export function createPostsModule({ store, queue, sourceExtractor }: Pick<AppContext, "store" | "queue" | "sourceExtractor">) {
  return createPostsRouter(createPostsService(createPostsRepository(store), queue, sourceExtractor));
}
