import { z } from "zod";
import type { PostContent } from "./posts.js";
import { modelTextList } from "./model-values.js";

export const audienceEvidence = z.object({
  id: z.string().min(1).max(80),
  url: z.string().url().refine((s) => /^https?:\/\//.test(s), "HTTP source required"),
  observedAt: z.string().datetime(),
  observation: z.string().min(10).max(2000),
  origin: z.enum(["manual", "search_excerpt"]).optional(),
  retrievedAt: z.string().datetime().optional(),
  publishedAt: z.string().datetime().optional(),
  /** The saved page's own text, kept separate from the owner's typed observation. */
  pageContent: z.string().min(1).max(8000).optional(),
  /** Whether the page was read; "unavailable" records a failed extraction. */
  pageStatus: z.enum(["extracted", "unavailable"]).optional(),
});
export type AudienceEvidence = z.infer<typeof audienceEvidence>;
export const sourceInput = z.object({
  id: z.string().min(1).max(80).optional(),
  url: z.string().trim().url(),
  observedAt: z.string().datetime(),
  observation: z.string().trim().min(10).max(2000),
});
export type SourceInput = z.infer<typeof sourceInput>;
export const evidencePersona = z.object({
  name: z.string().min(1).max(80),
  segment: z.string().min(1).max(300),
  goal: z.string().min(1).max(500),
  objection: z.string().min(1).max(500),
  evidenceIds: modelTextList(20, 80),
  assumptions: modelTextList(10, 500),
});
export type EvidencePersona = z.infer<typeof evidencePersona>;
export interface AudienceSnapshot {
  createdAt: string;
  basis: "hypothesis" | "provided_evidence";
  evidence: AudienceEvidence[];
  personas: EvidencePersona[];
  culturalAudit?: CulturalAudit;
}
export interface CulturalAudit {
  status: "complete" | "incomplete";
  findings: { persona: string; category: "stereotyping" | "unsupported_inference" | "cultural_context" | "persona_drift"; severity: "warning" | "high"; detail: string }[];
  consistency: { persona: string; consistent: boolean; reason: string }[];
}
export interface AudienceScores { clarity: number; relevance: number; trust: number }
export interface DraftVersion { version: number; content: PostContent; rationale: string; createdAt: string }
export interface AudienceReview {
  persona: string;
  status: "complete" | "incomplete";
  approve: boolean | null;
  opinion: string;
  /** The line from the draft this reviewer judged. Empty on an incomplete review. */
  quote?: string;
  /** What is wrong with that line, or what could still make the post fail. */
  problem?: string;
  scores?: AudienceScores;
}
export interface RoundDiagnostics {
  /** Reviews that gave the top mark in all three scores; a whole round of them is a broken reviewer. */
  topMarkReviews: number;
  scoredReviewers: number;
  totalReviewers: number;
  meanPairwiseDistance: number | null;
  scoreSpread: AudienceScores | null;
  similarOpinionPairs: number;
  consistentReviewers: number;
  checkedReviewers: number;
  consistencyRate: number | null;
}
export interface ReviewRound { round: number; draftVersion: number; reviews: AudienceReview[]; culturalAudit?: CulturalAudit; diagnostics?: RoundDiagnostics }
export type GenerationStep = "context" | "evidence" | "market" | "culture" | "creative" | "audience" | "personaAudit" | "combine" | "review" | "reviewAudit" | "done";
export interface GenerationRun {
  id: string;
  postId: string;
  createdAt: string;
  status: "queued" | "running" | "failed" | "completed";
  feedback: string;
  evidence: AudienceEvidence[];
  evidenceCollection?: { status: "collected" | "disabled" | "failed"; added: number; message: string };
  /** Where the search looked: the deployment's trusted floor, and the domains chosen for this market. */
  evidenceDomains?: { floor: string[]; chosen: string[] };
  next: GenerationStep;
  context: string;
  country: string;
  request: string;
  channel: string;
  market: string;
  culture: string;
  creative: PostContent | null;
  audience: AudienceSnapshot | null;
  drafts: DraftVersion[];
  rounds: ReviewRound[];
  error: string | null;
  language?: "ar" | "en";
  /** The run is waiting for provider quota. Recovery should not dispatch it before this instant. */
  retryAt?: string;
  /** Per-provider cooldown state, safe to persist with the generation run. */
  providerRouteStatus?: { id: string; status: "available" | "parked"; retryAt: string | null }[];
  /** The last round still objected, so the post is held for the owner instead of going out as ready. */
  held?: { reason: string; objections: { persona: string; quote: string; problem: string }[] };
}
export const regenerateInput = z.object({ feedback: z.string().trim().min(3).max(4000) });
