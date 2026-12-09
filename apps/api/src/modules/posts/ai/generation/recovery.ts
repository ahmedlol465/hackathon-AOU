import { MAX_GENERATION_ATTEMPTS, STALLED_MS, type GenerationRepository } from "./repository.js";
import type { PostQueue } from "../../../../jobs/post-queue.js";

/** generation_runs is the durable dispatch backlog. Safe to run in multiple API processes. */
export async function recoverGenerations(repository: GenerationRepository, queue: PostQueue) {
  // A run that has been silent for STALLED_MS is dead: fail it visibly instead of re-queuing it forever.
  await repository.failStalledGenerations(STALLED_MS);
  await repository.failExhaustedGenerations(MAX_GENERATION_ATTEMPTS);
  for (const id of await repository.recoverableGenerationPosts()) await queue.enqueue(id);
}
