import { z } from "zod";
import { modelTextList } from "./model-values.js";

export const COUNTRY_CODES = ["EG", "SA", "AE", "QA", "KW", "BH", "OM", "JO", "LB", "IQ", "PS", "MA", "DZ", "TN", "LY", "SD", "YE", "TR", "GB", "US", "DE", "FR", "IN"] as const;

/** What the owner tells us on the sign-up form, before the AI interview. */
export const intake = z.object({
  offerings: z.string().max(1000).optional(),
  audience: z.string().max(500).optional(),
  tone: z.string().max(300).optional(),
  notes: z.string().max(2000).optional(),
  language: z.enum(["ar", "en"]).optional(),
});
export type Intake = z.infer<typeof intake>;

export const businessInput = z.object({
  name: z.string().trim().min(1).max(120),
  industry: z.string().trim().min(1).max(80),
  website: z.string().url().optional(),
  country: z.string().length(2).optional(),
  description: z.string().max(2000).optional(),
  intake: intake.optional(),
});
export type BusinessInput = z.infer<typeof businessInput>;
/** New onboarding requires cultural context; legacy stored records remain readable. */
export const businessRegistrationInput = businessInput.extend({
  country: z.enum(COUNTRY_CODES),
  description: z.string().trim().min(10).max(2000),
});
export type BusinessRegistrationInput = z.infer<typeof businessRegistrationInput>;

export interface Business extends BusinessInput {
  id: string;
  ownerId: string;
  createdAt: string;
}

export const brandProfile = z.object({
  summary: z.string(),
  audience: z.string(),
  tone: modelTextList(10).refine((v) => v.length > 0),
  valueProps: modelTextList(20).refine((v) => v.length > 0),
  competitors: modelTextList(20).default([]),
  goals: modelTextList(20).refine((v) => v.length > 0),
  colors: modelTextList(10, 80).default([]),
  source: z.enum(["ai", "guided"]).optional(),
  editedByOwner: z.boolean().optional(),
});
export type BrandProfile = z.infer<typeof brandProfile>;

/** Human edits are explicit arrays, without model-output coercion or writable provenance. */
export const brandProfileEdit = z.object({
  summary: z.string().trim().min(1).max(40000),
  audience: z.string().trim().min(1).max(6000),
  tone: z.array(z.string().trim().min(1).max(1000)).min(1).max(10),
  valueProps: z.array(z.string().trim().min(1).max(1000)).min(1).max(20),
  competitors: z.array(z.string().trim().min(1).max(1000)).max(20),
  goals: z.array(z.string().trim().min(1).max(1000)).min(1).max(20),
  colors: z.array(z.string().trim().min(1).max(80)).max(10),
}).strict();
export type BrandProfileEdit = z.infer<typeof brandProfileEdit>;

export const INTERVIEW_MAX_ANSWERS = 6;
export type InterviewMode = "ai" | "guided";
export type InterviewTopic = "offerings" | "audience" | "tone" | "valueProps" | "competitors" | "goals";
export interface ChatTurn {
  role: "assistant" | "user";
  content: string;
  source?: InterviewMode;
  topic?: InterviewTopic;
}
export interface InterviewSession {
  id: string;
  businessId: string;
  status: "active" | "done";
  transcript: ChatTurn[];
}
export const answerInput = z.object({ answer: z.string().min(1).max(4000) });
