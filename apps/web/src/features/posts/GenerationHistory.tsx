import { useI18n } from "../../shared/i18n";
import { useEffect, useId, useRef, useState, type KeyboardEvent } from "react";
import type { CulturalAudit, EvidencePersona, GenerationRun, ReviewRound } from "@aou/shared";
import { postsApi } from "./posts.api";
import { errorMessage, generationErrorMessage } from "../../shared/api/http";
import { AiText } from "../../shared/ui/AiText";
import { dateLocale, getLocale } from "../../shared/i18n";

const date = (value: string) => new Date(value).toLocaleDateString(dateLocale());
const host = (value: string) => { try { return new URL(value).hostname; } catch { return value; } };

function Audit({ audit }: { audit?: CulturalAudit }) {
  const { tx } = useI18n();
  if (!audit) return null;
  return <details className="audit-panel">
    <summary>{tx("Cultural review")} <span className={audit.status === "incomplete" ? "badge warn" : audit.findings.length ? "badge warn" : "badge ok"}>{audit.status === "incomplete" ? tx("Unavailable") : audit.findings.length ? tx("Notes to consider") : tx("Checked")}</span></summary>
    {audit.status === "incomplete" ? <p className="error">{tx("Cultural review unavailable. No clearance inferred.")}</p> : <>
      {!audit.findings.length && <p className="muted">{tx("No issues flagged by the model. This is not independent validation.")}</p>}
      {audit.findings.map((finding, i) => <div key={i} className="audit-finding"><strong dir="auto">{finding.persona}</strong><span className="badge warn">{finding.severity === "high" ? tx("Important") : tx("Note")}</span><AiText text={finding.detail} /></div>)}
      {audit.consistency.map((item) => <div key={item.persona}><strong dir="auto">{item.persona}</strong><p>{item.consistent ? tx("Consistent with the persona") : tx("Possible persona drift")}</p><AiText text={item.reason} /></div>)}
    </>}
  </details>;
}

function PersonaCard({ persona, run }: { persona: EvidencePersona; run: GenerationRun }) {
  const { tx } = useI18n();
  const sources = run.audience!.evidence.filter((e) => persona.evidenceIds.includes(e.id));
  return <article className="audience-card">
    <header><div className="persona-avatar" aria-hidden="true">{persona.name.slice(0, 1)}</div><div><h4 dir="auto">{persona.name}</h4><p dir="auto" className="muted">{persona.segment}</p></div></header>
    <div className="persona-fact"><strong>{tx("Goal")}</strong><AiText text={persona.goal} /></div>
    <div className="persona-fact"><strong>{tx("What could stop them?")}</strong><AiText text={persona.objection} /></div>
    {persona.assumptions.length > 0 && <div className="persona-fact"><strong>{tx("Assumptions to validate")}</strong><ul>{persona.assumptions.map((assumption, i) => <li key={i} dir="auto">{assumption}</li>)}</ul></div>}
    <details className="persona-sources"><summary>{tx("Supporting sources (")}{sources.length})</summary>
      {!sources.length && <p className="muted">{tx("This persona is a hypothesis without supporting sources.")}</p>}
      {sources.map((source) => <div key={source.id}><a href={source.url} target="_blank" rel="noreferrer" dir="ltr">{host(source.url)}</a><p className="muted small">{source.origin === "search_excerpt" ? tx("Retrieved") : tx("Observed")} {date(source.retrievedAt ?? source.observedAt)}</p><AiText text={source.observation} /></div>)}
    </details>
  </article>;
}

function RoundView({ round }: { round: ReviewRound }) {
  const { tx } = useI18n();
  return <section className="round-panel">
    <h4>{tx("Round")} {round.round}</h4><p className="muted">{tx("All personas reviewed the same version before it was revised.")}</p>
    <div className="audience-grid">{round.reviews.map((review) => <article key={review.persona} className="audience-card">
      <header><h4 dir="auto">{review.persona}</h4><span className={review.status === "incomplete" ? "badge warn" : review.approve ? "badge ok" : "badge warn"}>{review.status === "incomplete" ? tx("Review incomplete") : review.approve ? tx("Approved") : tx("Needs improvement")}</span></header>
      <AiText text={review.opinion} />
      {review.scores && <dl className="review-scores"><div><dt>{tx("Clarity")}</dt><dd>{review.scores.clarity}<small>/5</small></dd></div><div><dt>{tx("Relevance")}</dt><dd>{review.scores.relevance}<small>/5</small></dd></div><div><dt>{tx("Trust")}</dt><dd>{review.scores.trust}<small>/5</small></dd></div></dl>}
    </article>)}</div>
    <Audit audit={round.culturalAudit} />
    {round.diagnostics && <details className="diagnostics"><summary>{tx("How varied and consistent were these reviews?")}</summary>
      <p>{tx("Scored reviewers:")} {round.diagnostics.scoredReviewers}/{round.diagnostics.totalReviewers}. {tx("Score disagreement (0–1):")} {round.diagnostics.meanPairwiseDistance?.toFixed(2) ?? tx("Not enough scored reviewers")}.</p>
      <p>{tx("Model consistency check:")} {round.diagnostics.checkedReviewers ? `${round.diagnostics.consistentReviewers}/${round.diagnostics.checkedReviewers}` : tx("Unavailable")}. {tx("Similar opinion pairs:")} {round.diagnostics.similarOpinionPairs}.</p>
      <p className="muted">{tx("These measures describe a simulation, not accuracy with real people.")}</p>
    </details>}
  </section>;
}

const TABS = ["Audience personas", "Review rounds", "Draft versions"];
export function GenerationHistory({ postId, providedRuns }: { postId: string; providedRuns?: GenerationRun[] }) {
  const { tx } = useI18n();
  const [runs, setRuns] = useState<GenerationRun[]>([]);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [attempt, setAttempt] = useState(0);
  const [tab, setTab] = useState(0);
  const buttons = useRef<(HTMLButtonElement | null)[]>([]);
  const id = useId();
  useEffect(() => {
    if (providedRuns) { setRuns(providedRuns); setLoading(false); setError(""); return; }
    let active = true;
    setError(""); setRuns([]); setLoading(true);
    void postsApi.generations(postId).then((data) => { if (active) { setRuns(data); setLoading(false); } }, (e) => { if (active) { setError(errorMessage(e)); setLoading(false); } });
    return () => { active = false; };
  }, [postId, attempt, providedRuns]);
  const moveTab = (event: KeyboardEvent, current: number) => {
    const step = getLocale() === "ar" ? -1 : 1;
    const next = event.key === "Home" ? 0 : event.key === "End" ? TABS.length - 1 : event.key === "ArrowRight" ? (current + step + TABS.length) % TABS.length : event.key === "ArrowLeft" ? (current - step + TABS.length) % TABS.length : null;
    if (next === null) return;
    event.preventDefault(); setTab(next); buttons.current[next]?.focus();
  };
  return <section className="card generation-history">
    <div className="card-head"><h3>{tx("Audience insights and history")}</h3></div>
    <p className="muted">{tx("See who reviewed your post, what they said, and how each version changed.")}</p>
    <div className="history-tabs" role="tablist" aria-label={tx("Generation details")}>{TABS.map((title, i) => <button key={title} type="button" ref={(element) => { buttons.current[i] = element; }} role="tab" id={`${id}-tab-${i}`} aria-controls={`${id}-panel`} aria-selected={tab === i} tabIndex={tab === i ? 0 : -1} onClick={() => setTab(i)} onKeyDown={(event) => moveTab(event, i)}>{tx(title)}</button>)}</div>
    {error && <p role="alert" className="error">{error} <button className="secondary" onClick={() => setAttempt((a) => a + 1)}>{tx("Retry history")}</button></p>}
    {loading && <p role="status">{tx("Loading...")}</p>}
    {!loading && !runs.length && !error && <p className="muted">{tx("No recorded attempts yet.")}</p>}
    <div role="tabpanel" id={`${id}-panel`} aria-labelledby={`${id}-tab-${tab}`} tabIndex={0}>
      {runs.map((run, index) => <details key={run.id} className="attempt-panel" open={index === runs.length - 1}>
        <summary>{tx("Attempt")} {index + 1} · <span className="badge">{tx(run.status)}</span> · {date(run.createdAt)}</summary>
        {run.feedback && <div className="feedback-note"><strong>{tx("Your feedback")}</strong><AiText text={run.feedback} /></div>}
        {run.error && <p role="alert" className="error">{generationErrorMessage(run.error)}</p>}
        {run.held && <div className="held-note" role="status"><strong>{tx("Held: the final round still objects")}</strong><p>{tx(run.held.reason)}</p><ul>{run.held.objections.map((objection) => <li key={objection.persona}><b dir="auto">{objection.persona}</b>{objection.quote && <q dir="auto">{objection.quote}</q>}{objection.problem && <span dir="auto">{objection.problem}</span>}</li>)}</ul></div>}
        {tab === 0 && <>
          <p className="simulation-note">{tx("These are simulated audience perspectives. Their feedback supports your judgment and does not replace research with real people.")}</p>
          {run.evidenceDomains && <p className="muted small">{tx("Searched: {domains}", { domains: [...run.evidenceDomains.floor, ...run.evidenceDomains.chosen].join(", ") })}</p>}
          {run.evidenceCollection && <p className="muted">{run.evidenceCollection.status === "collected" ? tx("Automatic research completed") : run.evidenceCollection.status === "failed" ? tx("Automatic research unavailable; using supplied sources or hypotheses") : tx("Automatic research is not enabled; using supplied sources or hypotheses")} · {run.evidenceCollection.added}{tx("sources added")}</p>}
          <div className="audience-grid">{run.audience?.personas.map((persona) => <PersonaCard key={persona.name} persona={persona} run={run} />)}</div>
          {!run.audience && <p className="muted">{tx("The audience is not ready yet.")}</p>}
          <Audit audit={run.audience?.culturalAudit} />
        </>}
        {tab === 1 && <>{run.rounds.map((round) => <RoundView key={round.round} round={round} />)}{!run.rounds.length && <p className="muted">{tx("No review rounds recorded yet.")}</p>}</>}
        {tab === 2 && <>{run.drafts.map((draft) => <details key={draft.version} className="version-panel"><summary>{draft.version === 0 ? tx("Initial combined draft") : tx("After round {v0}", { v0: draft.version })} — <bdi>{draft.content.headline}</bdi></summary><AiText text={draft.content.body} /><p className="hashtags" dir="auto">{draft.content.hashtags.join(" ")}</p><div className="editor-note"><strong>{tx("Why this version changed")}</strong><AiText text={draft.rationale} /></div></details>)}{!run.drafts.length && <p className="muted">{tx("No versions generated yet.")}</p>}</>}
      </details>)}
    </div>
  </section>;
}
