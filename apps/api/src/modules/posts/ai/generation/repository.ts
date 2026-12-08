import { randomUUID } from "node:crypto";
import type { AudienceEvidence, GenerationRun, Post } from "@aou/shared";

export type PostPatch = Partial<Pick<Post, "status" | "research" | "content" | "firstDraft" | "personaNotes" | "error" | "publishedAt" | "publishAt" | "externalUrl" | "missedAt">>;
export const LEASE_MS = 60_000;
export interface GenerationRepository {
  createPostGeneration(input: { businessId: string; request: string; channel: string | null; publishAt: string | null; evidence: AudienceEvidence[] }): Promise<Post>;
  recoverableGenerationPosts(): Promise<string[]>;
  /** Atomically creates a run and queues the post. Active runs cannot be replaced. */
  createGeneration(postId: string, feedback: string, evidence: AudienceEvidence[]): Promise<GenerationRun | null>;
  listGenerations(postId: string): Promise<GenerationRun[]>;
  retryGeneration(postId: string): Promise<boolean>;
  claimGeneration(postId: string, owner: string): Promise<GenerationRun | null>;
  renewGeneration(id: string, owner: string): Promise<boolean>;
  /** Fenced checkpoint + post update in one transaction; false means ownership was lost. */
  saveGeneration(run: GenerationRun, owner: string, patch?: PostPatch): Promise<boolean>;
}
export function newGeneration(postId: string, feedback: string, evidence: AudienceEvidence[]): GenerationRun {
  return {
    id: randomUUID(), postId, createdAt: new Date().toISOString(), status: "queued", feedback,
    evidence: structuredClone(evidence), next: "context", context: "", country: "", request: "", channel: "",
    market: "", culture: "", creative: null, audience: null, drafts: [], rounds: [], error: null,
  };
}
