import { expect, it } from "vitest";
import { currentStage, latestRound, roundCounts, workflowStages, changedWords } from "../../src/features/posts/generation/model";
import { completedRun, content, post, round, run } from "./fixtures";

it("derives 18 checkpoint stages, without completing a partially reviewed frozen draft", () => {
  const partial = run({ rounds: [round(1, 1)] });
  const stages = workflowStages(partial, post());
  expect(stages).toHaveLength(18);
  expect(stages.filter(stage => stage.complete)).toHaveLength(8);
  expect(stages.find(stage => stage.id === "review-1")).toMatchObject({ complete: false, current: true });
  expect(roundCounts(partial.rounds[0], 2)).toEqual({ recorded: 1, expected: 2, approved: 1, incomplete: 0 });
});
it("keeps the final V3 separate from round-three scores and completes only saved results", () => {
  const finished = completedRun();
  expect(finished.rounds.map(item => item.draftVersion)).toEqual([0, 1, 2]);
  expect(workflowStages(finished, post({ status: "draft_ready", content: content(3) })).filter(stage => stage.complete)).toHaveLength(18);
  expect(currentStage({ ...finished, next: "combine", drafts: finished.drafts.slice(0, 3) })).toBe("revision-3");
  expect(latestRound(finished)).toBe(3);
});
it("does not infer approvals from incomplete reviews", () => {
  const item = round(1, 1); item.reviews.push({ persona: "Omar", status: "incomplete", approve: null, opinion: "Unavailable" });
  expect(roundCounts(item, 2)).toMatchObject({ recorded: 2, approved: 1, incomplete: 1 });
  expect(workflowStages(run({ rounds: [item] }), post()).find(stage => stage.id === "review-1")).toMatchObject({ complete: true, attention: true });
});
it("highlights changed text while preserving shared text and empty/deleted content", () => {
  expect(changedWords("A quiet corner", "A warm corner")).toEqual([{ text: "A ", changed: false }, { text: "warm", changed: true }, { text: " corner", changed: false }]);
  expect(changedWords("same", "same")).toEqual([{ text: "same", changed: false }]);
  expect(changedWords("removed", "")).toEqual([]);
});

it("keeps saved cultural findings visible as attention rather than clearance", () => {
  const item = completedRun();
  item.audience!.culturalAudit!.findings.push({ persona: "Sara", category: "unsupported_inference", severity: "high", detail: "Missing evidence" });
  expect(workflowStages(item, post()).find(stage => stage.id === "personaAudit")).toMatchObject({ complete: true, attention: true });
});
