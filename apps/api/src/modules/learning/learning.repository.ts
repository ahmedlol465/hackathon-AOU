import type { Store } from "../../storage/contracts.js";
import { selectRepository } from "../../storage/select-repository.js";
export const createLearningRepository = (store: Store) => selectRepository(store, ["getBusiness", "getPost", "saveMetrics", "getMetrics", "topPosts"]);
export type LearningRepository = ReturnType<typeof createLearningRepository>;
