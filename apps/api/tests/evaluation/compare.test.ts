import { expect, it } from "vitest";
import { compareAudiences, spearman } from "../../src/modules/evaluation/compare.js";

const sample = () => ({
  calibrationParticipantIds: ["calibration-1"],
  humanRatings: Array.from({ length: 8 }, (_, i) => Array.from({ length: 3 }, (_, r) => ({ participantId: `holdout-${r}`, postId: `p${i}`, score: 1 + i / 2 }))).flat(),
  syntheticRatings: Array.from({ length: 8 }, (_, i) => (["description", "evidence", "calibrated"] as const).map((condition) => ({ condition, postId: `p${i}`, score: condition === "description" ? 5 - i / 2 : 1 + i / 2 }))).flat(),
});

it("handles tied ranks and undefined constant correlations", () => {
  expect(spearman([1, 1, 3, 4], [1, 1, 3, 4])).toBe(1);
  expect(spearman([1, 2, 3], [3, 2, 1])).toBe(-1);
  expect(spearman([1, 1, 1], [1, 2, 3])).toBeNull();
  expect(spearman([1], [1])).toBeNull();
});

it("compares matched posts with a reproducible paired bootstrap", () => {
  const result = compareAudiences(sample(), 200);
  expect(result).toMatchObject({ posts: 8, holdoutParticipants: 3, humanRatings: 24, results: { description: { spearman: -1 }, evidence: { spearman: 1, meanAbsoluteError: 0 } } });
  expect(result.pairedPostBootstrap.evidenceVsDescription!.interval95).toEqual([2, 2]);
  expect(compareAudiences(sample(), 200)).toEqual(result);
});

it("rejects contamination, duplicate ratings, unmatched conditions and inadequate coverage", () => {
  const overlap = sample(); overlap.calibrationParticipantIds.push("holdout-0");
  expect(() => compareAudiences(overlap)).toThrow("separate");
  const duplicate = sample(); duplicate.humanRatings.push(duplicate.humanRatings[0]!);
  expect(() => compareAudiences(duplicate)).toThrow("Duplicate participant");
  const missing = sample(); missing.syntheticRatings.pop();
  expect(() => compareAudiences(missing)).toThrow("same holdout posts");
  const sparse = sample(); sparse.humanRatings.pop();
  expect(() => compareAudiences(sparse)).toThrow("3 distinct");
});
