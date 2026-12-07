import { z } from "zod";

/** What the owner tells us on the sign-up form, before the AI interview. */
export const intake = z.object({
  offerings: z.string().max(1000).optional(),
  audience: z.string().max(500).optional(),
  tone: z.string().max(300).optional(),
  notes: z.string().max(2000).optional(),
});
export type Intake = z.infer<typeof intake>;

export const businessInput = z.object({
  name: z.string().min(1).max(120),
  industry: z.string().min(1).max(80),
  website: z.string().url().optional(),
  country: z.string().length(2).optional(),
  description: z.string().max(2000).optional(),
  intake: intake.optional(),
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
