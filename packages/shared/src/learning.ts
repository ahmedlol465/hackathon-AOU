import { z } from "zod";

export const postMetrics = z.object({
  reach: z.number().int().min(0).default(0),
  likes: z.number().int().min(0).default(0),
  comments: z.number().int().min(0).default(0),
  shares: z.number().int().min(0).default(0),
  notes: z.string().max(1000).optional(),
});
export type PostMetricsInput = z.infer<typeof postMetrics>;
export interface PostMetrics extends PostMetricsInput {
  postId: string;
  businessId: string;
  recordedAt: string;
}
