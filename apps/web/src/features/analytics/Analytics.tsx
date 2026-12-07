import { analyticsApi } from "./analytics.api";
import { useEffect, useState } from "react";
import type { Business } from "@aou/shared";

import { Empty, Icon, Loading, Soon } from "../../shared/ui";
import { errorMessage } from "../../shared/api/http";
import { locale, t } from "../../shared/i18n";

type Insights = Awaited<ReturnType<typeof analyticsApi.insights>>;
type Usage = Awaited<ReturnType<typeof analyticsApi.usage>>;

export function Analytics({ business }: { business: Business | null }) {
  const [insights, setInsights] = useState<Insights | null>(null);
  const [usage, setUsage] = useState<Usage | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (!business) return;
    // A slower answer for the previous business must never replace the current one.
    let active = true;
    setInsights(null); setUsage(null); setError(null);
    void Promise.all([analyticsApi.insights(business.id), analyticsApi.usage(business.id)])
      .then(([i, u]) => { if (active) { setInsights(i); setUsage(u); } })
      .catch((e) => { if (active) setError(errorMessage(e)); });
    return () => { active = false; };
  }, [business]);

  if (!business) return <Empty icon="chart" title={t("No business yet")}>{t("Create a business first.")}</Empty>;
  if (error) return <p role="alert" className="error">{error}</p>;
  if (!insights || !usage) return <Loading rows={4} />;

  const totals = insights.topPosts.reduce(
    (acc, row) => ({
      reach: acc.reach + row.metrics.reach,
      engagement: acc.engagement + row.metrics.likes + row.metrics.comments + row.metrics.shares,
    }),
    { reach: 0, engagement: 0 },
  );
  const maxScore = Math.max(1, ...insights.topPosts.map((row) => row.metrics.likes + 2 * row.metrics.comments + 3 * row.metrics.shares + row.metrics.reach / 100));

  return (
    <>
      <div className="page-title row">
        <div>
          <h2>{t("Analytics")}</h2>
          <p className="muted">{t("Results from your published posts.")}</p>
        </div>
        <span className="soon-wrap">
          <select disabled aria-label={t("Date range (coming soon)")} title={t("Coming soon")}><option>{t("Last 30 days")}</option></select>
          <Soon />
        </span>
      </div>
      <div className="stat-grid">
        <div className="stat-card">
          <span className="stat-ico"><Icon name="chart" size={18} /></span>
          <div><span className="stat-label">{t("Total reach")}</span><strong className="stat-value">{totals.reach.toLocaleString(locale())}</strong></div>
        </div>
        <div className="stat-card">
          <span className="stat-ico"><Icon name="target" size={18} /></span>
          <div><span className="stat-label">{t("Total engagement")}</span><strong className="stat-value">{totals.engagement.toLocaleString(locale())}</strong></div>
        </div>
        <div className="stat-card">
          <span className="stat-ico"><Icon name="pen" size={18} /></span>
          <div><span className="stat-label">{t("Posts measured")}</span><strong className="stat-value">{insights.measuredPosts}</strong></div>
        </div>
        <div className="stat-card">
          <span className="stat-ico"><Icon name="wand" size={18} /></span>
          <div><span className="stat-label">{t("AI calls")}</span><strong className="stat-value">{usage.calls}</strong></div>
        </div>
      </div>
      <div className="card">
        <div className="card-head"><h3><Icon name="chart" /> {t("Top posts")}</h3></div>
        {insights.topPosts.length === 0 ? (
          <Empty icon="chart" title={t("No results yet")}>{t("Publish a post, then record its results from the Content Studio.")}</Empty>
        ) : (
          <ul className="insight-list">
            {insights.topPosts.map((row, i) => {
              const score = row.metrics.likes + 2 * row.metrics.comments + 3 * row.metrics.shares + row.metrics.reach / 100;
              return (
                <li key={row.postId} className="insight">
                  <span className="rank">#{i + 1}</span>
                  <div className="insight-main">
                    <strong>{row.request}</strong>
                    <span className="muted small">
                      {row.channel ?? t("default")} · {t("reach")} {row.metrics.reach.toLocaleString(locale())} · {row.metrics.likes} {t("likes")} · {row.metrics.comments} {t("comments")} · {row.metrics.shares} {t("shares")}
                      {row.metrics.notes ? ` · ${row.metrics.notes}` : ""}
                      {row.externalUrl ? <> · <a href={row.externalUrl} target="_blank" rel="noreferrer">{t("view post")}</a></> : null}
                    </span>
                    <div className="bar"><span style={{ width: `${Math.max(3, Math.round((score / maxScore) * 100))}%` }} /></div>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>
      <div className="card">
        <div className="card-head"><h3><Icon name="wand" /> {t("AI usage")}</h3></div>
        <dl className="facts">
          {Object.entries(usage.byModel).map(([model, m]) => (
            <div className="fact" key={model}>
              <dt>{model}</dt>
              <dd>{m.calls} {t("calls")} · {m.promptTokens.toLocaleString(locale())} {t("prompt tokens")} · {m.completionTokens.toLocaleString(locale())} {t("completion tokens")}{m.errors ? ` · ${m.errors} ${t("errors")}` : ""}</dd>
            </div>
          ))}
          {usage.calls === 0 && <div className="fact"><dt>{t("No AI calls yet")}</dt><dd>{t("Usage appears here once the AI runs.")}</dd></div>}
        </dl>
        <p className="muted small">{t("Charts, audience and revenue views")} <Soon /></p>
      </div>
    </>
  );
}
