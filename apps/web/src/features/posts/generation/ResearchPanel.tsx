import type { GenerationRun } from "@aou/shared";
import { dateLocale, useI18n } from "../../../shared/i18n";
import { AiText } from "../../../shared/ui/AiText";
import { AuditPanel } from "./AuditPanel";

export function ResearchPanel({ run, compact = false }: { run: GenerationRun | null; compact?: boolean }) {
  const { tx } = useI18n();
  const evidence = run?.audience?.evidence ?? run?.evidence ?? [];
  const collection = run?.evidenceCollection;
  return <section className={`research-panel${compact ? " compact" : ""}`} aria-label={tx("Research & evidence")}>
    <div className="section-heading"><div><span className="eyebrow">{tx("Context notebook")}</span><h2>{tx("Research & evidence")}</h2></div><span className="badge">{tx("{count} sources", { count: evidence.length })}</span></div>
    <div className="research-status"><strong>{tx("Evidence collection")}</strong><p>{!collection ? tx("Awaiting evidence collection results") : collection.status === "collected" ? tx("Automatic research completed") : collection.status === "failed" ? tx("Automatic research unavailable; using supplied sources or hypotheses") : tx("Automatic research is not enabled; using supplied sources or hypotheses")}</p></div>
    <details open={!compact} className="research-entry"><summary>{tx("Market analysis")} <span className="badge">{run?.market ? tx("Saved") : tx("Awaiting results")}</span></summary>{run?.market ? <AiText text={run.market} /> : <p className="muted">{tx("Awaiting market analysis results")}</p>}</details>
    <details open={!compact} className="research-entry"><summary>{tx("Cultural context")} <span className="badge">{run?.culture ? tx("Saved") : tx("Awaiting results")}</span></summary>{run?.culture ? <AiText text={run.culture} /> : <p className="muted">{tx("Awaiting cultural context results")}</p>}</details>
    {run?.creative && <details className="research-entry"><summary>{tx("Independent creative idea")}</summary><h3 dir="auto">{run.creative.headline}</h3><AiText text={run.creative.body} /></details>}
    <div className="source-list"><h3>{tx("Evidence references")}</h3><p className="muted small">{tx("Source excerpts are unverified. They inform hypotheses, not proven audience behavior.")}</p>{!evidence.length ? <p className="muted">{tx("No supporting sources saved yet.")}</p> : evidence.map((source, index) => <details key={source.id} className="source-note"><summary><span className="source-number">{String(index + 1).padStart(2, "0")}</span><bdi>{new URL(source.url).hostname}</bdi><span className="badge">{source.origin === "search_excerpt" ? tx("Retrieved") : tx("Observed")}</span></summary><a href={source.url} target="_blank" rel="noreferrer" className="source-url" dir="ltr">{source.url}</a><p className="muted small">{new Date(source.observedAt).toLocaleDateString(dateLocale())}</p><AiText text={source.observation} /></details>)}</div>
    {!compact && <AuditPanel audit={run?.audience?.culturalAudit} />}
  </section>;
}
