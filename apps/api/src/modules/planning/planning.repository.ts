import type { Store } from "../../storage/contracts.js";
import { selectRepository } from "../../storage/select-repository.js";
export const createPlanningRepository = (store: Store) => selectRepository(store, [
  "getBusiness", "getProfile", "getStrategy", "saveStrategy", "listCalendar", "replaceCalendar", "getEntry", "updateEntry", "createEntry", "deleteEntry", "approveCalendar", "topPosts",
]);
export type PlanningRepository = ReturnType<typeof createPlanningRepository>;
