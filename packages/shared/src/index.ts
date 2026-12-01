import { z } from "zod";

export const registerInput = z.object({
  email: z.string().email().max(254),
  password: z.string().min(8).max(128),
  name: z.string().min(1).max(100),
});
export type RegisterInput = z.infer<typeof registerInput>;

export const loginInput = z.object({ email: z.string().email(), password: z.string().min(1) });
export type LoginInput = z.infer<typeof loginInput>;

export const businessInput = z.object({
  name: z.string().min(1).max(120),
  industry: z.string().min(1).max(80),
  website: z.string().url().optional(),
  country: z.string().length(2).optional(),
  description: z.string().max(2000).optional(),
});
export type BusinessInput = z.infer<typeof businessInput>;

export interface Business extends BusinessInput {
  id: string;
  ownerId: string;
  createdAt: string;
}

export const brandProfile = z.object({
  summary: z.string(),
  audience: z.string(),
  tone: z.array(z.string()).min(1),
  valueProps: z.array(z.string()).min(1),
  competitors: z.array(z.string()).default([]),
  goals: z.array(z.string()).min(1),
  colors: z.array(z.string()).default([]),
});
export type BrandProfile = z.infer<typeof brandProfile>;

export interface ChatTurn { role: "assistant" | "user"; content: string }
export interface InterviewSession {
  id: string;
  businessId: string;
  status: "active" | "done";
  transcript: ChatTurn[];
}
export const answerInput = z.object({ answer: z.string().min(1).max(4000) });

export const strategy = z.object({
  positioning: z.string(),
  pillars: z.array(z.object({ name: z.string(), description: z.string() })).min(1).max(6),
  channels: z.array(z.string()).min(1).max(5),
  postsPerWeek: z.number().int().min(1).max(14),
  kpis: z.array(z.string()).min(1),
});
export type Strategy = z.infer<typeof strategy>;
export type ApprovalStatus = "draft" | "approved";
export interface StoredStrategy { strategy: Strategy; status: ApprovalStatus }

export interface CalendarEntry {
  id: string;
  businessId: string;
  date: string; // YYYY-MM-DD
  channel: string;
  pillar: string;
  topic: string;
  status: ApprovalStatus;
}
export type NewCalendarEntry = Omit<CalendarEntry, "id" | "businessId" | "status">;

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
export const calendarRequest = z.object({ startDate: isoDate, weeks: z.number().int().min(1).max(4).default(4) });
export const entryPatch = z.object({
  date: isoDate.optional(),
  channel: z.string().min(1).optional(),
  pillar: z.string().min(1).optional(),
  topic: z.string().min(1).max(300).optional(),
});
export type EntryPatch = z.infer<typeof entryPatch>;

export type PostStatus = "queued" | "researching" | "writing" | "draft_ready" | "approved" | "rejected" | "failed";
export const postContent = z.object({
  headline: z.string(),
  body: z.string(),
  hashtags: z.array(z.string()).default([]),
  imagePrompt: z.string(),
});
export type PostContent = z.infer<typeof postContent>;
export interface Post {
  id: string;
  businessId: string;
  request: string;
  channel: string | null;
  status: PostStatus;
  research: string | null;
  content: PostContent | null;
  error: string | null;
}
export const postRequest = z.object({
  request: z.string().min(3).max(1000),
  channel: z.string().min(1).optional(),
});

export interface PostImage {
  id: string;
  postId: string;
  prompt: string;
  mime: string;
  status: "draft" | "approved" | "rejected";
}
