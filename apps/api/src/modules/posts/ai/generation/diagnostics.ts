import type { AudienceScores, ReviewRound, RoundDiagnostics } from "@aou/shared";

const dimensions = ["clarity", "relevance", "trust"] as const;
const words = (text: string) => new Set(text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []);
/** Measures disagreement on one frozen draft. Changes in opinion between revised drafts
 * are not treated as persona drift. These are diagnostics, not accuracy estimates. */
export function roundDiagnostics(round: ReviewRound, totalReviewers: number): RoundDiagnostics {
  const complete = round.reviews.filter((r) => r.status === "complete");
  const scored = complete.filter((r): r is typeof r & { scores: AudienceScores } => !!r.scores);
  let distance = 0, pairs = 0, similarOpinionPairs = 0;
  for (let i = 0; i < scored.length; i++) for (let j = i + 1; j < scored.length; j++) {
    distance += dimensions.reduce((sum, k) => sum + Math.abs(scored[i]!.scores[k] - scored[j]!.scores[k]), 0) / 12;
    pairs++;
  }
  for (let i = 0; i < complete.length; i++) for (let j = i + 1; j < complete.length; j++) {
    const a = words(complete[i]!.opinion), b = words(complete[j]!.opinion);
    const union = new Set([...a, ...b]);
    if (a.size >= 3 && b.size >= 3 && [...a].filter((w) => b.has(w)).length / union.size >= 0.8) similarOpinionPairs++;
  }
  const consistency = round.culturalAudit?.status === "complete" ? round.culturalAudit.consistency : [];
  const consistent = consistency.filter((c) => c.consistent).length;
  return {
    topMarkReviews: scored.filter((r) => r.scores.clarity === 5 && r.scores.relevance === 5 && r.scores.trust === 5).length,
    scoredReviewers: scored.length, totalReviewers,
    meanPairwiseDistance: pairs ? distance / pairs : null,
    scoreSpread: scored.length >= 2 ? Object.fromEntries(dimensions.map((k) => [k, Math.max(...scored.map((r) => r.scores[k])) - Math.min(...scored.map((r) => r.scores[k]))])) as unknown as AudienceScores : null,
    similarOpinionPairs, consistentReviewers: consistent, checkedReviewers: consistency.length,
    consistencyRate: consistency.length ? consistent / consistency.length : null,
  };
}
