import type { PostMetricsInput } from "@aou/shared";
import { ownedBusiness, ownedPost } from "../../core/access.js";
import { AppError } from "../../core/errors.js";
import type { LearningRepository } from "./learning.repository.js";
export function createLearningService(repository: LearningRepository) {
  return {
    async saveMetrics(ownerId: string, postId: string, metrics: PostMetricsInput) {
      const post = await ownedPost(repository, ownerId, postId);
      if (post.status !== "published") throw new AppError(409, "not_published", { status: post.status });
      await repository.saveMetrics(postId, post.businessId, metrics);
      return repository.getMetrics(postId);
    },
    async metrics(ownerId: string, postId: string) {
      await ownedPost(repository, ownerId, postId);
      const metrics = await repository.getMetrics(postId);
      if (!metrics) throw new AppError(404, "not_found");
      return metrics;
    },
    async insights(ownerId: string, businessId: string) {
      await ownedBusiness(repository, ownerId, businessId);
      const top = await repository.topPosts(businessId, 5);
      return { measuredPosts: top.length, topPosts: top.map((t) => ({ postId: t.post.id, request: t.post.request, channel: t.post.channel, externalUrl: t.post.externalUrl, metrics: t.metrics })) };
    },
  };
}
export type LearningService = ReturnType<typeof createLearningService>;
