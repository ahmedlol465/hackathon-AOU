import type { ResearchReport as Report } from "@aou/shared";
import { t } from "../../shared/i18n";

export function ResearchReport({ report }: { report: Report }) {
  return <section className="card research-report"><div className="card-head"><h3>{t("Research before strategy")}</h3><span className="badge">{report.status === "complete" ? t("Source-supported analysis") : t("Provisional analysis")}</span></div>
    <p className="muted small">{t("Source support is not independent proof. Unknown assumptions still need validation with real customers.")}</p>
    <p dir="auto">{report.market.summary}</p>
    <details><summary>{t("Market, culture and competitor findings")}</summary><h4>{t("Market opportunities")}</h4><ul>{report.market.opportunities.map((item, i) => <li key={i} dir="auto">{item}</li>)}</ul><h4>{t("Cultural context")}</h4><ul>{[...report.culture.guidance, ...report.culture.risks].map((item, i) => <li key={i} dir="auto">{item}</li>)}</ul><h4>{t("Competitor analysis")}</h4>{report.competitors.map((item, i) => <article key={i}><strong dir="auto">{item.name}</strong><p dir="auto">{item.findings}</p><small>{item.sourceIds.length ? item.sourceIds.join(", ") : t("Unverified competitor information")}</small></article>)}<h4>{t("Claim checks")}</h4>{report.claims.map((claim, i) => <article key={i}><span className="badge">{t(claim.status)}</span><p dir="auto">{claim.claim}</p><p className="muted small" dir="auto">{claim.reason}</p></article>)}<h4>{t("Sources")}</h4>{report.sources.map(source => <p key={source.id}><a href={source.url} target="_blank" rel="noreferrer"><bdi>{source.url}</bdi></a><br /><small>{source.id}</small></p>)}{report.missing.length > 0 && <><h4>{t("Information still missing")}</h4><ul>{report.missing.map((item, i) => <li key={i} dir="auto">{item}</li>)}</ul></>}<h4>{t("Agent actions and reasons")}</h4><ol>{report.actions.map((action, i) => <li key={i} dir="auto">{action.reason}</li>)}</ol></details>
  </section>;
}
