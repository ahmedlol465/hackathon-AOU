import { expect, it } from "vitest";
import type { GenerationRun } from "@aou/shared";
import { buildPostGraph } from "../../src/modules/posts/ai/generation/graph.js";
import { newGeneration } from "../../src/modules/posts/ai/generation/repository.js";
import { LLMRateLimitError, type LLMProvider } from "../../src/providers/llm.js";

function waitingRun(next: GenerationRun["next"]): GenerationRun {
  const run = newGeneration("post-id", "", []);
  run.next = next;
  run.audience = {
    createdAt: new Date().toISOString(),
    basis: "hypothesis",
    evidence: [],
    personas: [{ name: "Late-night student", segment: "A nearby student", goal: "Find dinner", objection: "Price", evidenceIds: [], assumptions: ["This customer segment exists"] }],
  };
  run.drafts = [{ version: 0, content: { headline: "Late dinner", body: "Open late tonight", hashtags: [], imagePrompt: "A bowl of food" }, rationale: "", createdAt: new Date().toISOString() }];
  run.rounds = [{ round: 1, draftVersion: 0, reviews: [] }];
  run.country = "EG";
  return run;
}

const throttled: LLMProvider = { complete: async () => { throw new LLMRateLimitError("All configured LLM routes are rate-limited", 60_000); } };

it("does not swallow a quota wait inside the persona audit", async () => {
  const run = waitingRun("personaAudit");
  const graph = buildPostGraph(throttled, async () => {}, async (r) => r);
  await expect(graph.invoke({ run })).rejects.toBeInstanceOf(LLMRateLimitError);
});

it("does not turn a quota wait during persona review into an incomplete review", async () => {
  const run = waitingRun("review");
  const graph = buildPostGraph(throttled, async () => {}, async (r) => r);
  await expect(graph.invoke({ run })).rejects.toBeInstanceOf(LLMRateLimitError);
});
