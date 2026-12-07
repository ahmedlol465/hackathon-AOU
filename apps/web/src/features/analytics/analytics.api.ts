import type { PostMetrics, PostMetricsInput } from "@aou/shared";
import { json } from "../../shared/api/http";

export const analyticsApi = {
  metrics: (postId: string) => json<PostMetrics>("GET", `/posts/${postId}/metrics`),
  saveMetrics: (postId: string, m: PostMetricsInput) => json<PostMetrics>("PUT", `/posts/${postId}/metrics`, m),
  insights: (bizId: string) => json<{ measuredPosts: number; topPosts: { postId: string; request: string; channel: string | null; externalUrl: string | null; metrics: PostMetrics }[] }>("GET", `/businesses/${bizId}/insights`),
  /** The AI usage of this one business, not the whole database. */
  usage: (businessId: string) => json<{ calls: number; errors: number; byModel: Record<string, { calls: number; promptTokens: number; completionTokens: number; errors: number }> }>("GET", `/businesses/${businessId}/usage`),
};
