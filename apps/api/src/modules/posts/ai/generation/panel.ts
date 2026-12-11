import type { EvidencePersona, ReviewRound } from "@aou/shared";
export const PANEL_SIZE = 100;
export const REVIEW_BATCH_SIZE = 10;
const situations = ["First purchase", "Comparing alternatives", "Returning after a bad experience", "Buying for someone else", "Limited time", "Planning ahead", "Needs more product information", "Switching from a competitor", "Considering a repeat purchase", "Unsure whether the product fits"];
const styles = ["Evidence seeking", "Price cautious", "Convenience focused", "Quality focused", "Skeptical of advertising", "Needs clear terms", "Values consistency", "Prefers practical details", "Needs reassurance", "Ready only when the benefit is specific"];

/** Equal scenario coverage is a design choice, never an estimate of population proportions. */
export function buildPanel(archetypes: EvidencePersona[]): EvidencePersona[] {
  if (!archetypes.length || archetypes.length > 10) throw new Error("Expected 1-10 audience archetypes");
  return Array.from({ length: PANEL_SIZE }, (_, index) => {
    const base = archetypes[index % archetypes.length]!;
    const variant = Math.floor(index / archetypes.length);
    const id = `P${String(index + 1).padStart(3, "0")}`;
    return { ...structuredClone(base), name: `${base.name.slice(0, 70)} · ${id}`, simulation: { id, archetype: base.name, situation: situations[variant % situations.length]!, decisionStyle: styles[Math.floor(variant / situations.length) % styles.length]! } };
  });
}

/** Product stopping policy for a synthetic review, not an empirical success threshold. */
export function reviewDecision(round: ReviewRound, expected: number): { action: "accept" | "revise" | "human_review"; reason: string } {
  const complete = round.reviews.filter(review => review.status === "complete" && review.scores);
  const highRisk = round.culturalAudit?.status !== "complete" || round.culturalAudit.findings.some(finding => finding.severity === "high") || round.culturalAudit.consistency.some(item => !item.consistent);
  const repetitive = (round.diagnostics?.similarOpinionPairs ?? 0) >= expected * (expected - 1) / 4;
  const approved = complete.filter(review => review.approve).length;
  const trusted = complete.length ? complete.reduce((sum, review) => sum + review.scores!.trust, 0) / complete.length : 0;
  if (!complete.length && round.reviews.length === expected) return { action: "human_review", reason: "No complete simulated reviews are available. Stop repeated requests and ask the owner to review the saved draft." };
  if (expected === PANEL_SIZE && complete.length === expected && !highRisk && !repetitive && approved / expected >= .8 && trusted >= 3.5) return { action: "accept", reason: "All 100 simulated reviews completed; the disclosed approval/trust policy passed and no high-severity cultural findings remain. Real-world performance is unproven." };
  if (round.round >= 3) return { action: "human_review", reason: "The three-round budget is exhausted or evidence/reviews remain incomplete. The last evaluated draft needs owner review; no further synthetic improvement is assumed." };
  if (repetitive) return { action: "revise", reason: "Too many simulated opinions repeat the same wording. Seek distinct persona-specific objections before accepting this simulation." };
  return { action: "revise", reason: highRisk ? "Address cultural findings or unavailable checks before accepting the draft." : "Address recorded audience objections and trust concerns, then evaluate the revised draft with the same personas." };
}
