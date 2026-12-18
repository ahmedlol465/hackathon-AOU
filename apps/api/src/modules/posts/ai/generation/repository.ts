import { randomUUID } from "node:crypto";
import type { AudienceEvidence, GenerationRun, Post } from "@aou/shared";

export type PostPatch = Partial<Pick<Post, "status" | "research" | "content" | "firstDraft" | "personaNotes" | "error" | "publishedAt" | "publishAt" | "externalUrl" | "missedAt">>;
export const LEASE_MS = 60_000;
/** A run whose lease expired this long ago is dead, not merely between attempts. */
export const STALLED_MS = 10 * 60_000;
export const STALLED_ERROR = "Generation stopped making progress. Retry to start again.";
/** Automatic attempts per post, so a failing provider cannot be hammered by the recovery loop. */
export const MAX_GENERATION_ATTEMPTS = 3;
export const ATTEMPTS_ERROR = "Automatic retries stopped after three attempts. Retry the post when you are ready.";
export interface GenerationRepository {
  createPostGeneration(input: { businessId: string; request: string; channel: string | null; publishAt: string | null; evidence: AudienceEvidence[] }): Promise<Post>;
  recoverableGenerationPosts(): Promise<string[]>;
  /** Fails runs that stopped checking in long ago, so a dead run cannot be re-queued forever. */
  failStalledGenerations(staleMs: number): Promise<number>;
  /** Fails queued or running runs that already used their automatic attempts. */
  failExhaustedGenerations(maxAttempts: number): Promise<number>;
  /** Atomically creates a run and queues the post. Active runs cannot be replaced. */
  createGeneration(postId: string, feedback: string, evidence: AudienceEvidence[]): Promise<GenerationRun | null>;
  listGenerations(postId: string): Promise<GenerationRun[]>;
  retryGeneration(postId: string): Promise<boolean>;
  claimGeneration(postId: string, owner: string): Promise<GenerationRun | null>;
  renewGeneration(id: string, owner: string): Promise<boolean>;
  /** Persists a provider-quota wait without consuming an automatic generation attempt. */
  deferGeneration(run: GenerationRun, owner: string, patch?: PostPatch): Promise<boolean>;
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
