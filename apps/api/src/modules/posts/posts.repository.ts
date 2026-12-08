import type { Store } from "../../storage/contracts.js";
import { selectRepository } from "../../storage/select-repository.js";
export const createPostsRepository = (store: Store) => selectRepository(store, [
  "getBusiness", "getProfile", "getStrategy", "getPost", "listPosts", "updatePost",
  "createPostGeneration", "listGenerations", "retryGeneration", "createGeneration", "getEntry", "markEntryUsed", "closeMissedPosts", "listCalendar", "topPosts",
]);
export type PostsRepository = ReturnType<typeof createPostsRepository>;
