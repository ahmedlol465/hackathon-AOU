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
  /** Off by default: the AI leaves every post in review. On: it publishes the posts it plans. */
  autoPublish: boolean;
}
export const autoPublishInput = z.object({ enabled: z.boolean() });
export const countryInput = z.object({ country: z.enum(COUNTRY_CODES) });

export const brandProfile = z.object({
  summary: z.string(),
  audience: z.string(),
  tone: modelTextList(10).refine((v) => v.length > 0),
  valueProps: modelTextList(20).refine((v) => v.length > 0),
  competitors: modelTextList(20).default([]),
  goals: modelTextList(20).refine((v) => v.length > 0),
  colors: modelTextList(10, 80).default([]),
});
export type BrandProfile = z.infer<typeof brandProfile>;

/** One turn of the onboarding interview. A question carries the profile field it was asked for. */
export interface ChatTurn { role: "assistant" | "user"; content: string; field?: string }
/** Who produced the question: the model, or the scripted interview that runs when it cannot. */
export type InterviewSource = "model" | "scripted";
export interface InterviewQuestion { done: false; question: string; source?: InterviewSource }
export interface InterviewResult { done: true; profile: BrandProfile; source?: InterviewSource }
export interface InterviewSession {
  id: string;
  businessId: string;
  status: "active" | "done";
  transcript: ChatTurn[];
}
export const answerInput = z.object({ answer: z.string().min(1).max(4000) });
