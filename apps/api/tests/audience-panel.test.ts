import { expect, it } from "vitest";
import { buildPanel, reviewDecision } from "../src/modules/posts/ai/generation/panel.js";
import { testPersonas } from "./support/post-replies.js";
import type { ReviewRound } from "@aou/shared";
it("creates exactly 100 stable, distinct identities and buying contexts without changing archetypes", () => {
  const panel = buildPanel(testPersonas);
  expect(panel).toHaveLength(100); expect(new Set(panel.map(persona => persona.name)).size).toBe(100);
  expect(new Set(panel.map(persona => JSON.stringify(persona.simulation))).size).toBe(100);
  expect(buildPanel(testPersonas)).toEqual(panel);
  panel[0]!.goal = "tampered"; expect(testPersonas[0]!.goal).not.toBe("tampered");
});
it("accepts a complete strong simulation early, revises objections and hands incomplete work to a human at the limit", () => {
  const round: ReviewRound = { round: 1, draftVersion: 0, reviews: buildPanel(testPersonas).map(persona => ({ persona: persona.name, status: "complete", approve: true, opinion: "Specific benefit", scores: { clarity: 4, relevance: 4, trust: 4 } })), culturalAudit: { status: "complete", findings: [], consistency: [] } };
  expect(reviewDecision(round, 100).action).toBe("accept");
  round.diagnostics = { scoredReviewers: 100, totalReviewers: 100, meanPairwiseDistance: 0, scoreSpread: null, similarOpinionPairs: 4950, consistentReviewers: 100, checkedReviewers: 100, consistencyRate: 1 };
  expect(reviewDecision(round, 100).action).toBe("revise");
  delete round.diagnostics;
  round.reviews[0]!.status = "incomplete"; expect(reviewDecision(round, 100).action).toBe("revise");
  round.round = 3; expect(reviewDecision(round, 100).action).toBe("human_review");
});
