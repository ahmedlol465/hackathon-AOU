import { postAllows, validPublishTime, type AudienceEvidence, type PostContent } from "@aou/shared";
import { ownedBusiness, ownedPost } from "../../core/access.js";
import { AppError } from "../../core/errors.js";
import type { PostQueue } from "../../jobs/post-queue.js";
import type { PostsRepository } from "./posts.repository.js";

export function createPostsService(repository: PostsRepository, queue: PostQueue) {
  const dispatch = (id: string) => {
    void queue.enqueue(id).catch((e) => console.error("generation dispatch delayed; recovery will retry", (e as Error).message));
  };
  return {
    async request(ownerId: string, businessId: string, data: { request: string; channel?: string; publishAt?: string; evidence: AudienceEvidence[] }) {
      const business = await ownedBusiness(repository, ownerId, businessId);
      if (data.publishAt && !validPublishTime(data.publishAt)) throw new AppError(400, "publish_time_too_soon");
      const strategy = await repository.getStrategy(business.id);
      if (strategy?.status !== "approved" || !await repository.getProfile(business.id)) throw new AppError(409, "strategy_not_approved");
      const wanted = data.channel?.toLowerCase();
      const channel = wanted ? strategy.strategy.channels.find((c) => c.toLowerCase() === wanted) : null;
      if (wanted && !channel) throw new AppError(400, "unknown_channel");
      const post = await repository.createPostGeneration({ businessId, request: data.request, channel: channel ?? null, publishAt: data.publishAt ?? null, evidence: data.evidence });
      dispatch(post.id);
      return post;
    },
    async list(ownerId: string, businessId: string) {
      await ownedBusiness(repository, ownerId, businessId);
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
