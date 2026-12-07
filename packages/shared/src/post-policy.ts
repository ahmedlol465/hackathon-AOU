import type { PostStatus } from "./posts.js";

/** Status eligibility only. Ownership, content and transactional checks remain in services/storage. */
const allowedStatuses = {
  review: ["draft_ready"],
  edit: ["draft_ready"],
  retry: ["failed"],
  regenerate: ["draft_ready", "rejected"],
  generate_image: ["draft_ready", "approved"],
  publish: ["approved"],
  start_generation: ["queued", "draft_ready", "rejected"],
  process_generation: ["queued", "researching", "writing", "reviewing", "failed"],
} as const satisfies Record<string, readonly PostStatus[]>;

export type PostAction = keyof typeof allowedStatuses;
export function postAllows(status: string, action: PostAction): boolean {
  return allowedStatuses[action].some((allowed) => allowed === status);
}
