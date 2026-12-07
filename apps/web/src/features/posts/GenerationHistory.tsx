import { postsApi } from "./posts.api";
import { useEffect, useState } from "react";
import type { CulturalAudit, GenerationRun } from "@aou/shared";
import { errorMessage } from "../../shared/api/http";

function Audit({ audit }: { audit?: CulturalAudit }) {
  if (!audit) return null;
  return <div className="note">
    <strong>Cultural review</strong>
    {audit.status === "incomplete" ? <p className="error">Cultural review unavailable. No clearance inferred.</p> : <>
      {!audit.findings.length && <p className="muted">No issues flagged by the model. This is not independent validation.</p>}
      <ul>{audit.findings.map((f, i) => <li key={i}><strong>{f.persona}</strong> · {f.severity} · {f.category.replaceAll("_", " ")}: {f.detail}</li>)}</ul>
      <ul>{audit.consistency.map((c) => <li key={c.persona}>{c.persona}: {c.consistent ? "consistent with persona" : "possible persona drift"} — {c.reason}</li>)}</ul>
    </>}
  </div>;
}

export function GenerationHistory({ postId }: { postId: string }) {
  const [runs, setRuns] = useState<GenerationRun[]>([]);
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let active = true;
    setError(""); setRuns([]);
    void postsApi.generations(postId).then((data) => { if (active) setRuns(data); }, (e) => { if (active) setError(errorMessage(e)); });
    return () => { active = false; };
  }, [postId, attempt]);
  return <section className="card">
    <h3>Generation history</h3>
    {error && <p role="alert">{error} <button className="secondary" onClick={() => setAttempt((a) => a + 1)}>Retry history</button></p>}
    {!runs.length && !error && <p className="muted">No recorded attempts yet.</p>}
    {runs.map((run, i) => <details key={run.id}>
      <summary>Attempt {i + 1} · {run.status} · {new Date(run.createdAt).toLocaleString()}{run.rounds.some((r) => r.reviews.some((x) => x.status === "incomplete")) ? " · Some reviews are incomplete" : ""}</summary>
      {run.feedback && <p><strong>Your feedback:</strong> {run.feedback}</p>}
      {run.error && <p role="alert">{run.error}</p>}
      <p className="muted">Audience personas are hypotheses. Sources and search excerpts have not been independently verified. These reviews do not predict real audience performance.</p>
      {run.evidenceCollection && <p>Automatic sources: {run.evidenceCollection.status} · {run.evidenceCollection.added} added. {run.evidenceCollection.message}</p>}
      <Audit audit={run.audience?.culturalAudit} />
      {run.audience?.personas.map((p) => <div key={p.name}>
        <h4>{p.name}</h4><p>{p.segment}</p>
        <p>Goal: {p.goal}. Barrier: {p.objection}</p>
        {p.assumptions.length > 0 && <p>Assumptions: {p.assumptions.join("; ")}</p>}
        <p>{p.evidenceIds.length} supporting sources</p>
        <ul>{p.evidenceIds.map((id) => {
          const e = run.audience!.evidence.find((e) => e.id === id);
          return e ? <li key={id}><a href={e.url} target="_blank" rel="noreferrer">Source</a> · {e.origin === "search_excerpt" ? "Search excerpt retrieved" : "Observed"} {new Date(e.retrievedAt ?? e.observedAt).toLocaleDateString()}{e.publishedAt ? ` · Published ${new Date(e.publishedAt).toLocaleDateString()}` : ""}: {e.observation}</li> : null;
        })}</ul>
      </div>)}
      {run.drafts.map((draft) => <details key={draft.version}>
        <summary>{draft.version === 0 ? "Initial combined draft" : `After round ${draft.version}`}: {draft.content.headline}</summary>
        <p style={{ whiteSpace: "pre-wrap" }}>{draft.content.body}</p>
        <p>{draft.content.hashtags.join(" ")}</p>
        <p><strong>Editor reasoning:</strong> {draft.rationale}</p>
        {run.rounds.filter((r) => r.draftVersion === draft.version).map((round) => <div key={round.round}>
          <strong>Round {round.round}</strong>
          <ul>{round.reviews.map((r) => <li key={r.persona}><strong>{r.persona}</strong> · {r.status === "incomplete" ? "Review incomplete" : r.approve ? "Approved" : "Objected"}: {r.opinion}{r.scores && <small> · Clarity {r.scores.clarity}/5 · Relevance {r.scores.relevance}/5 · Trust {r.scores.trust}/5</small>}</li>)}</ul>
          <Audit audit={round.culturalAudit} />
          {round.diagnostics && <div>
            <p>Scored reviewers: {round.diagnostics.scoredReviewers}/{round.diagnostics.totalReviewers}. Score disagreement (0–1): {round.diagnostics.meanPairwiseDistance?.toFixed(2) ?? "Not enough scored reviewers"}.</p>
            <p>Model consistency check: {round.diagnostics.checkedReviewers ? `${round.diagnostics.consistentReviewers}/${round.diagnostics.checkedReviewers}` : "Unavailable"}. Similar opinion pairs: {round.diagnostics.similarOpinionPairs}.</p>
            {round.diagnostics.scoreSpread && <p>Score spread (0–4): clarity {round.diagnostics.scoreSpread.clarity}, relevance {round.diagnostics.scoreSpread.relevance}, trust {round.diagnostics.scoreSpread.trust}.</p>}
            <p className="muted">These diagnostics describe this simulation. Disagreement does not prove diversity or accuracy, and agreement does not prove real-world validity.</p>
          </div>}
        </div>)}
      </details>)}
    </details>)}
  </section>;
}
