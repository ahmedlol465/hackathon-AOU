import { randomUUID } from "node:crypto";
import { audienceEvidence, postAllows, type AudienceEvidence, type PostContent, type SourceInput } from "@aou/shared";
import { ownedBusiness, ownedPost } from "../../core/access.js";
import { AppError } from "../../core/errors.js";
import type { PostQueue } from "../../jobs/post-queue.js";
import type { PostsRepository } from "./posts.repository.js";
import { observe } from "./observation/observe.js";
import { publicSourceUrl, SOURCE_CONTENT_LIMIT, type SourceExtractor } from "./ai/generation/source-extractor.js";

/** A scheduled post needs this much notice, and this much room from the post before or after it. */
export const PUBLISH_LEAD_MS = 30 * 60_000;
export const PUBLISH_GAP_MS = 30 * 60_000;
/** A scheduled post this far past its time is not going out late; it goes back to drafts. */
export const MISSED_GRACE_MS = 60 * 60_000;

export function createPostsService(repository: PostsRepository, queue: PostQueue, extractor?: SourceExtractor) {
  const dispatch = (id: string) => {
    void queue.enqueue(id).catch((e) => console.error("generation dispatch delayed; recovery will retry", (e as Error).message));
  };
  return {
    async request(ownerId: string, businessId: string, data: { request: string; channel?: string; publishAt?: string; entryId?: string; evidence: AudienceEvidence[] }) {
      const business = await ownedBusiness(repository, ownerId, businessId);
      const strategy = await repository.getStrategy(business.id);
      if (strategy?.status !== "approved" || !await repository.getProfile(business.id)) throw new AppError(409, "strategy_not_approved");
      const wanted = data.channel?.toLowerCase();
      const channel = wanted ? strategy.strategy.channels.find((c) => c.toLowerCase() === wanted) : null;
      if (wanted && !channel) throw new AppError(400, "unknown_channel");
      if (data.publishAt) {
        const at = Date.parse(data.publishAt);
        if (!Number.isFinite(at)) throw new AppError(400, "invalid_input");
        if (at - Date.now() < PUBLISH_LEAD_MS) throw new AppError(400, "publish_too_soon");
        // Two posts half an hour apart compete with each other; keep a real gap between them.
        const scheduled = (await repository.listPosts(business.id))
          .filter((p) => p.publishAt && p.status !== "published" && p.status !== "rejected")
          .map((p) => Date.parse(p.publishAt!));
        if (scheduled.some((other) => Math.abs(other - at) < PUBLISH_GAP_MS)) throw new AppError(400, "publish_gap_too_small");
      }
      const entry = data.entryId ? await repository.getEntry(data.entryId) : null;
      if (data.entryId && (!entry || entry.businessId !== business.id)) throw new AppError(400, "invalid_input");
      const post = await repository.createPostGeneration({ businessId, request: data.request, channel: channel ?? null, publishAt: data.publishAt ?? null, evidence: data.evidence });
      if (entry) await repository.markEntryUsed(entry.id, post.id);
      dispatch(post.id);
      return post;
    },
    /** Reads a supplied page and returns it with the owner's note kept as a separate observation. */
    async saveSource(ownerId: string, businessId: string, data: SourceInput) {
      await ownedBusiness(repository, ownerId, businessId);
      const url = publicSourceUrl(data.url);
      if (!url) throw new AppError(400, "invalid_input");
      url.hash = "";
      const source = {
        id: data.id ?? `source-${randomUUID()}`,
        url: url.href,
        observedAt: data.observedAt,
        observation: data.observation,
        origin: "manual" as const,
      };
      try {
        if (!extractor) throw new Error("Source extraction is not configured");
        const pageContent = (await extractor.extract(url.href)).slice(0, SOURCE_CONTENT_LIMIT);
        return audienceEvidence.parse({ ...source, pageContent, pageStatus: "extracted", retrievedAt: new Date().toISOString() });
      } catch {
        return audienceEvidence.parse({ ...source, pageStatus: "unavailable" });
      }
    },
    /** What the AI would look at, and the day it would fill, without creating anything. */
    async observation(ownerId: string, businessId: string) {
      const business = await ownedBusiness(repository, ownerId, businessId);
      const strategy = await repository.getStrategy(business.id);
      if (strategy?.status !== "approved") throw new AppError(409, "strategy_not_approved");
      const recorded = await repository.topPosts(business.id, 20);
      const calendar = await repository.listCalendar(business.id);
      return observe({ calendar, recorded, strategy: strategy.strategy, now: new Date() });
    },
    /** The observation loop: read what the app recorded, pick the day from it, then generate. */
    async observed(ownerId: string, businessId: string) {
      const business = await ownedBusiness(repository, ownerId, businessId);
      const strategy = await repository.getStrategy(business.id);
      if (strategy?.status !== "approved") throw new AppError(409, "strategy_not_approved");
      const recorded = await repository.topPosts(business.id, 20);
      const calendar = await repository.listCalendar(business.id);
      const seen = observe({ calendar, recorded, strategy: strategy.strategy, now: new Date() });
      const post = await repository.createPostGeneration({
        businessId: business.id,
        request: `${seen.slot.topic} (${seen.slot.pillar})`.slice(0, 1000),
        channel: seen.slot.channel,
        publishAt: `${seen.slot.date}T09:00:00.000Z`,
        evidence: seen.evidence,
      });
      if (seen.slot.entryId) await repository.markEntryUsed(seen.slot.entryId, post.id);
      dispatch(post.id);
      return { post, observation: { summary: seen.summary, judged: seen.judged, pending: seen.pending } };
    },
    async list(ownerId: string, businessId: string) {
      const business = await ownedBusiness(repository, ownerId, businessId);
      await repository.closeMissedPosts(new Date(Date.now() - MISSED_GRACE_MS).toISOString(), business.id);
      return repository.listPosts(businessId);
    },
    get: (ownerId: string, postId: string) => ownedPost(repository, ownerId, postId),
    async history(ownerId: string, postId: string) {
      await ownedPost(repository, ownerId, postId);
      return repository.listGenerations(postId);
    },
    async review(ownerId: string, postId: string, status: "approved" | "rejected") {
      const post = await ownedPost(repository, ownerId, postId);
      if (!postAllows(post.status, "review")) throw new AppError(409, "not_reviewable", { status: post.status });
      await repository.updatePost(postId, { status });
      return { ...post, status };
    },
    async retry(ownerId: string, postId: string) {
      const post = await ownedPost(repository, ownerId, postId);
      if (!postAllows(post.status, "retry") || !await repository.retryGeneration(postId)) throw new AppError(409, "not_failed");
      dispatch(postId);
      return { ...post, status: "queued", error: null };
    },
    async edit(ownerId: string, postId: string, content: PostContent) {
      const post = await ownedPost(repository, ownerId, postId);
      if (!postAllows(post.status, "edit")) throw new AppError(409, "not_reviewable", { status: post.status });
      await repository.updatePost(postId, { content });
      return { ...post, content };
    },
    async regenerate(ownerId: string, postId: string, feedback: string) {
      const post = await ownedPost(repository, ownerId, postId);
      if (!postAllows(post.status, "regenerate")) throw new AppError(409, "not_reviewable", { status: post.status });
      const previous = (await repository.listGenerations(postId)).at(-1);
      const combinedFeedback = previous?.feedback ? `${previous.feedback}\n\nLatest feedback: ${feedback}` : feedback;
      if (!await repository.createGeneration(postId, combinedFeedback.slice(-12000), previous?.evidence ?? [])) throw new AppError(409, "generation_active");
      dispatch(postId);
      return { ...post, status: "queued", error: null };
    },
  };
}
export type PostsService = ReturnType<typeof createPostsService>;
