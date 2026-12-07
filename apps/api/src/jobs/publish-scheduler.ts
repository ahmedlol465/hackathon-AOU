import type { PublishStore } from "../storage/contracts.js";
import type { PublishingService } from "../modules/publishing/publishing.service.js";
import { randomUUID } from "node:crypto";
import { AppError } from "../core/errors.js";
import { MISSED_GRACE_MS } from "../modules/posts/posts.service.js";

/** How often the API looks for posts whose scheduled time has arrived. */
export const PUBLISH_SWEEP_MS = 30_000;
/** Stop retrying a scheduled post after this many failed deliveries. */
export const MAX_PUBLISH_ATTEMPTS = 3;
/** A claim older than this belongs to a process that died mid-publish, and may be taken again. */
export const PUBLISH_CLAIM_TTL_MS = 5 * 60_000;

export interface PublishSweepDeps {
  store: PublishStore;
  publishing: Pick<PublishingService, "publishScheduled">;
  /** Identifies this sweep's claim; injectable so tests can name it. */
  newClaimId?: () => string;
}

export interface PublishSweepResult {
  published: string[];
  failed: { postId: string; attempts: number; error: string; gaveUp: boolean }[];
}

/**
 * Publishes approved posts whose scheduled time has arrived.
 *
 * A failed delivery is counted on the post; after `maxAttempts` the post keeps its
 * approved status and the error stays visible, but it is no longer retried, so a
 * broken channel cannot loop forever.
 */
export async function publishDuePosts(deps: PublishSweepDeps, now: Date = new Date(), options: { limit?: number; maxAttempts?: number } = {}): Promise<PublishSweepResult> {
  const maxAttempts = options.maxAttempts ?? MAX_PUBLISH_ATTEMPTS;
  // A time this far gone is a missed post, not a late one: it belongs back in drafts.
  await deps.store.closeMissedPosts(new Date(now.getTime() - MISSED_GRACE_MS).toISOString(), null);
  const claimId = (deps.newClaimId ?? randomUUID)();
  const due = await deps.store.claimDuePosts({
    claimId, now: now.toISOString(), limit: options.limit ?? 20, maxAttempts, claimTtlMs: PUBLISH_CLAIM_TTL_MS,
  });
  const result: PublishSweepResult = { published: [], failed: [] };
  for (const post of due) {
    try {
      await deps.publishing.publishScheduled(post.id);
      await deps.store.releasePostClaim(post.id, claimId);
      result.published.push(post.id);
    } catch (e) {
      const error = (e instanceof AppError ? String(e.details.message ?? e.code) : (e as Error).message).slice(0, 300);
      const attempts = await deps.store.bumpPublishAttempts(post.id);
      const gaveUp = attempts >= maxAttempts;
      if (gaveUp) await deps.store.updatePost(post.id, { error: `Scheduled publishing gave up after ${attempts} attempts: ${error}` });
      result.failed.push({ postId: post.id, attempts, error, gaveUp });
    }
  }
  return result;
}
