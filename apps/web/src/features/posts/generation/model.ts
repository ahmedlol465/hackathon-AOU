import type { GenerationRun, Post, ReviewRound } from "@aou/shared";
export interface WorkflowStage { id: string; label: string; complete: boolean; attention?: boolean; current: boolean }
export function currentStage(run: GenerationRun | null): string {
  if (!run) return "context";
  if (run.next === "combine") return run.rounds.length ? `revision-${run.rounds.length}` : "draft-0";
  if (run.next === "review") {
    const version = run.drafts.at(-1)?.version ?? 0;
    return `review-${version + 1}`;
  }
  if (run.next === "reviewAudit") return `audit-${run.rounds.at(-1)?.round ?? 1}`;
  return run.next === "done" ? "ready" : run.next;
}
export function workflowStages(run: GenerationRun | null, post: Post | null): WorkflowStage[] {
  const current = currentStage(run);
  // A failed run keeps its last stage in `next`, so it must not be drawn as the stage in progress.
  const stalled = run?.status === "failed";
  const stage = (id: string, label: string, complete: boolean, attention = false): WorkflowStage => ({ id, label, complete, attention, current: current === id && !complete && !stalled });
  const stages = [
    stage("context", "Business context", !!run?.context),
    stage("evidence", "Evidence collection", !!run?.evidenceCollection, run?.evidenceCollection?.status === "failed"),
    stage("market", "Market analysis", !!run?.market),
    stage("culture", "Cultural context", !!run?.culture),
    stage("creative", "Creative idea", !!run?.creative),
    stage("audience", "Audience personas", !!run?.audience),
    stage("personaAudit", "Persona cultural audit", !!run?.audience?.culturalAudit, run?.audience?.culturalAudit?.status === "incomplete" || !!run?.audience?.culturalAudit?.findings.length),
    stage("draft-0", "Initial draft · V0", !!run?.drafts.some(draft => draft.version === 0)),
  ];
  for (let n = 1; n <= 3; n++) {
    if (run?.next === "done" && run.agentActions?.length && n > run.rounds.length) break;
    const round = run?.rounds.find(item => item.round === n);
    const expected = run?.audience?.personas.length ?? 0;
    stages.push(stage(`review-${n}`, `Audience review ${n}`, !!round && expected > 0 && round.reviews.length === expected, round?.reviews.some(review => review.status === "incomplete")), stage(`audit-${n}`, `Round ${n} cultural audit`, !!round?.culturalAudit, round?.culturalAudit?.status === "incomplete" || !!round?.culturalAudit?.findings.length), stage(`revision-${n}`, `Revision · V${n}`, !!run?.drafts.some(draft => draft.version === n)));
  }
  stages.push(stage("ready", "Ready for human review", run?.status === "completed" && !!post?.content && !["queued", "researching", "writing", "reviewing", "failed"].includes(post.status)));
  return stages;
}
export function latestRound(run: GenerationRun | null): number {
  if (!run) return 1;
  return Math.min(3, Math.max(1, run.rounds.at(-1)?.round ?? 1, run.next === "review" ? (run.drafts.at(-1)?.version ?? 0) + 1 : 1));
}
export function roundCounts(round: ReviewRound | undefined, expected: number) {
  const recorded = round?.reviews.length ?? 0;
  return { expected, recorded, approved: round?.reviews.filter(review => review.status === "complete" && review.approve === true).length ?? 0, incomplete: round?.reviews.filter(review => review.status === "incomplete").length ?? 0 };
}
/** Token comparison marks changed text, without claiming semantic improvement. */
export function changedWords(before: string, after: string): { text: string; changed: boolean }[] {
  const a = before.split(/(\s+)/), b = after.split(/(\s+)/);
  let start = 0, end = 0;
  while (start < a.length && start < b.length && a[start] === b[start]) start++;
  while (end < a.length - start && end < b.length - start && a[a.length - 1 - end] === b[b.length - 1 - end]) end++;
  return [{ text: b.slice(0, start).join(""), changed: false }, { text: b.slice(start, b.length - end).join(""), changed: true }, { text: end ? b.slice(-end).join("") : "", changed: false }].filter(item => item.text);
}
