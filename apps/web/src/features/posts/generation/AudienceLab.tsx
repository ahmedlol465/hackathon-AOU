import { useId, useState } from "react";
import type { GenerationRun } from "@aou/shared";
import { useI18n } from "../../../shared/i18n";
import { AiText } from "../../../shared/ui/AiText";
import { Tabs } from "../../../shared/ui/Tabs";
import { AuditPanel } from "./AuditPanel";
import { roundCounts } from "./model";

export function AudienceLab({ run, roundNumber, onRound }: { run: GenerationRun | null; roundNumber: number; onRound: (round: number) => void }) {
  const { tx } = useI18n();
  const tabsId = useId();
  const personas = run?.audience?.personas ?? [];
  const [page, setPage] = useState(0);
  const currentPage = Math.min(page, Math.max(0, Math.ceil(personas.length / 10) - 1));
  const visible = personas.slice(currentPage * 10, currentPage * 10 + 10);
  const round = run?.rounds.find(item => item.round === roundNumber);
  const counts = roundCounts(round, personas.length);
  const draft = run?.drafts.find(item => item.version === (round?.draftVersion ?? roundNumber - 1));
  return <section className="audience-lab" aria-label={tx("Audience Lab")}>
    <div className="section-heading"><div><span className="eyebrow">{tx("Audience intelligence")}</span><h2>{tx("Audience Lab")}</h2></div><span className="badge hypothesis">{tx("Simulated hypotheses")}</span></div>
    <p className="simulation-note">{tx("These are simulated audience perspectives. Their feedback supports your judgment and does not replace research with real people.")}</p>
    {personas.length === 100 && <p className="inline-notice">{tx("100 simulated people cover different buying situations. Equal scenario coverage is a design choice, not measured market share.")}</p>}
    {personas.length > 10 && <div className="actions"><button className="secondary" disabled={currentPage === 0} onClick={() => setPage(currentPage - 1)}>{tx("Previous people")}</button><span role="status">{tx("Showing {start}–{end} of {count} people", { start: currentPage * 10 + 1, end: Math.min(personas.length, currentPage * 10 + 10), count: personas.length })}</span><button className="secondary" disabled={(currentPage + 1) * 10 >= personas.length} onClick={() => setPage(currentPage + 1)}>{tx("Next people")}</button></div>}
    {!!run?.agentActions?.length && <div role="status"><h3>{tx("Agent decisions")}</h3>{run.agentActions.map(action => <p key={action.round}><strong>{tx(action.action)}</strong> · <span dir="auto">{tx(action.reason)}</span></p>)}</div>}
    <Tabs id={tabsId} label={tx("Review rounds")} value={String(roundNumber)} onChange={value => onRound(Number(value))} items={[1, 2, 3].map(number => ({ value: String(number), label: tx(`Round ${number}`), disabled: number > 1 && !run?.drafts.some(item => item.version === number - 1) && !run?.rounds.some(item => item.round === number) }))} />
    <div role="tabpanel" id={`${tabsId}-panel`} aria-labelledby={`${tabsId}-tab-${roundNumber}`} tabIndex={0}><div className="round-context"><div><span className="eyebrow">{tx("Frozen draft under review")}</span><strong>{tx("Version {version}", { version: round?.draftVersion ?? roundNumber - 1 })}</strong></div><div><strong className="numeric">{counts.recorded}/{counts.expected}</strong><span>{tx("reviews recorded")}</span></div><div><strong>{counts.approved}</strong><span>{tx("Reviewer approvals")}</span></div>{counts.incomplete > 0 && <div><strong>{counts.incomplete}</strong><span>{tx("Incomplete evaluations")}</span></div>}</div>
    <p className="muted small">{tx("Everyone in this round reviews the same frozen version. The next revision is a separate draft.")}</p>
    {!personas.length && <div className="waiting-state"><span className="spinner" /><h3>{tx("Awaiting audience personas")}</h3><p>{tx("The behavioral audience will appear after its checkpoint is saved.")}</p></div>}
    {personas.length > 0 && <><div className="table-wrap evaluation-matrix"><table><caption className="sr-only">{tx("Audience evaluation matrix")}</caption><thead><tr><th>{tx("Reviewer")}</th><th>{tx("Clarity")}</th><th>{tx("Relevance")}</th><th>{tx("Trust")}</th><th>{tx("Status")}</th></tr></thead><tbody>{visible.map(persona => {
      const review = round?.reviews.find(item => item.persona === persona.name);
      return <tr key={persona.name}><td><strong dir="auto">{persona.name}</strong><small dir="auto">{persona.segment}</small></td>{(["clarity", "relevance", "trust"] as const).map(criterion => <td key={criterion}>{review?.status === "complete" && review.scores ? <span className="score-cell"><b dir="ltr">{review.scores[criterion]}<small>/5</small></b><i aria-hidden="true"><span style={{ inlineSize: `${review.scores[criterion] / 5 * 100}%` }} /></i></span> : <span className="muted" aria-label={tx("Not available")}>—</span>}</td>)}<td><span className={`badge ${!review ? "" : review.status === "incomplete" ? "warn" : review.approve ? "ok" : "warn"}`}>{!review ? tx("Pending review") : review.status === "incomplete" ? tx("Review incomplete") : review.approve ? tx("Approved") : tx("Needs improvement")}</span></td></tr>;
    })}</tbody></table></div><div className="reviewer-feedback">{visible.map((persona, index) => {
      const review = round?.reviews.find(item => item.persona === persona.name);
      const sources = run!.audience!.evidence.filter(source => persona.evidenceIds.includes(source.id));
      return <article className={`reviewer-card${review ? " recorded" : ""}`} key={persona.name}><div className="reviewer-heading"><span className="persona-initial">{String(currentPage * 10 + index + 1).padStart(2, "0")}</span><div><h3 dir="auto">{persona.name}</h3><p className="muted small" dir="auto">{persona.segment}</p></div></div>{!review ? <p className="pending-review">{tx("Awaiting this review. No opinion has been recorded yet.")}</p> : review.status === "incomplete" ? <p className="error">{tx("Review unavailable; no approval inferred.")}</p> : <AiText text={review.opinion} />}
        <details><summary>{tx("Persona profile & evidence")}</summary><dl className="persona-details"><div><dt>{tx("Goal")}</dt><dd><AiText text={persona.goal} /></dd></div><div><dt>{tx("What could stop them?")}</dt><dd><AiText text={persona.objection} /></dd></div></dl>{persona.simulation && <p className="muted small">{tx(persona.simulation.situation)} · {tx(persona.simulation.decisionStyle)}</p>}<h4>{tx("Assumptions to validate")}</h4><ul>{persona.assumptions.map((assumption, i) => <li key={i} dir="auto">{assumption}</li>)}</ul><h4>{tx("Evidence references")}</h4>{sources.length ? sources.map(source => <div className="source-reference" key={source.id}><a href={source.url} target="_blank" rel="noreferrer"><bdi>{new URL(source.url).hostname}</bdi></a><AiText text={source.observation} /></div>) : <p className="muted small">{tx("This persona is a hypothesis without supporting sources.")}</p>}</details>
      </article>;
    })}</div></>}
    {draft && <details className="frozen-draft"><summary>{tx("Inspect evaluated draft · V{version}", { version: draft.version })}</summary><h3 dir="auto">{draft.content.headline}</h3><AiText text={draft.content.body} /></details>}
    <AuditPanel audit={round?.culturalAudit} />
    {run?.drafts.some(item => item.version === roundNumber) ? <div className="revision-notice"><strong>{tx("Revision V{version} is saved", { version: roundNumber })}</strong><p>{tx("Read the editor rationale in the version comparison.")}</p>{roundNumber === 3 && <p>{run?.agentActions?.length ? tx("The last evaluated draft is preserved. Review rounds stop when the feedback is sufficient or human review is needed.") : tx("Final V3 has no fourth audience review. Round 3 scores describe V2.")}</p>}</div> : run?.next !== "done" && counts.expected > 0 && counts.recorded === counts.expected && <p className="waiting-state compact">{round?.culturalAudit ? tx("Awaiting the revised draft") : tx("Awaiting the round cultural audit")}</p>}
    {round?.diagnostics && <details className="diagnostics"><summary>{tx("Simulation diagnostics")}</summary><dl className="diagnostic-grid"><div><dt>{tx("Scored reviewers")}</dt><dd>{round.diagnostics.scoredReviewers}/{round.diagnostics.totalReviewers}</dd></div><div><dt>{tx("Score disagreement (0–1)")}</dt><dd>{round.diagnostics.meanPairwiseDistance?.toFixed(2) ?? "—"}</dd></div><div><dt>{tx("Model consistency")}</dt><dd>{round.diagnostics.checkedReviewers ? `${round.diagnostics.consistentReviewers}/${round.diagnostics.checkedReviewers}` : "—"}</dd></div><div><dt>{tx("Similar opinion pairs")}</dt><dd>{round.diagnostics.similarOpinionPairs}</dd></div></dl><p className="muted small">{tx("These measures describe a simulation, not accuracy with real people.")}</p></details>}
    </div>
  </section>;
}
