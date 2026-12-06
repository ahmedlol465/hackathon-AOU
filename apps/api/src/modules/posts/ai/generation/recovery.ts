import type { GenerationRepository } from "./repository.js";
import type { PostQueue } from "../../../../jobs/post-queue.js";

/** generation_runs is the durable dispatch backlog. Safe to run in multiple API processes. */
export async function recoverGenerations(repository: GenerationRepository, queue: PostQueue) {
  for (const id of await repository.recoverableGenerationPosts()) await queue.enqueue(id);
}
