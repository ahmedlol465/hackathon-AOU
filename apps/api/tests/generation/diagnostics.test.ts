import { expect, it } from "vitest";
import type { ReviewRound } from "@aou/shared";
import { roundDiagnostics } from "../../src/modules/posts/ai/generation/diagnostics.js";

it("measures per-draft score disagreement and repeated opinions without claiming accuracy", () => {
  const round: ReviewRound = { round: 1, draftVersion: 0, reviews: [
    { persona: "A", status: "complete", approve: true, opinion: "The benefit is clear", scores: { clarity: 1, relevance: 1, trust: 1 } },
    { persona: "B", status: "complete", approve: false, opinion: "The benefit is clear", scores: { clarity: 5, relevance: 5, trust: 5 } },
  ], culturalAudit: { status: "complete", findings: [], consistency: [{ persona: "A", consistent: true, reason: "Matches" }, { persona: "B", consistent: false, reason: "Contradicts goal" }] } };
  expect(roundDiagnostics(round, 2)).toMatchObject({ meanPairwiseDistance: 1, similarOpinionPairs: 1, scoreSpread: { clarity: 4, relevance: 4, trust: 4 }, consistencyRate: 0.5 });
});

it("returns unavailable metrics for missing scores or failed audits", () => {
  const round: ReviewRound = { round: 1, draftVersion: 0, reviews: [{ persona: "A", status: "incomplete", approve: null, opinion: "Unavailable" }], culturalAudit: { status: "incomplete", findings: [], consistency: [] } };
  expect(roundDiagnostics(round, 1)).toMatchObject({ meanPairwiseDistance: null, scoreSpread: null, consistencyRate: null, checkedReviewers: 0, scoredReviewers: 0 });
});
