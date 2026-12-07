import { useI18n } from "../../shared/i18n";
import { analyticsApi } from "./analytics.api";
import { useEffect, useState } from "react";
import type { Business } from "@aou/shared";

import { Empty, Icon, Loading } from "../../shared/ui";
import { errorMessage } from "../../shared/api/http";

type Insights = Awaited<ReturnType<typeof analyticsApi.insights>>;
type Usage = Awaited<ReturnType<typeof analyticsApi.usage>>;

export function Analytics({ business }: { business: Business | null }) {
  const { tx } = useI18n();
  const [insights, setInsights] = useState<Insights | null>(null);
  const [usage, setUsage] = useState<Usage | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (!business) return;
    let active = true;
    setInsights(null); setUsage(null); setError(null);
    void Promise.all([analyticsApi.insights(business.id), analyticsApi.usage()])
      .then(([i, u]) => { if (active) { setInsights(i); setUsage(u); } })
      .catch((e) => { if (active) setError(errorMessage(e)); });
    return () => { active = false; };
  }, [business]);

  if (!business) return <Empty icon="chart" title={tx("No business yet")}>{tx("Create a business first.")}</Empty>;
  if (error) return <p role="alert" className="error">{error}</p>;
  if (!insights || !usage) return <Loading rows={4} />;

  const totals = insights.topPosts.reduce(
    (acc, t) => ({
      reach: acc.reach + t.metrics.reach,
      engagement: acc.engagement + t.metrics.likes + t.metrics.comments + t.metrics.shares,
    }),
    { reach: 0, engagement: 0 },
  );
  const maxScore = Math.max(1, ...insights.topPosts.map((t) => t.metrics.likes + 2 * t.metrics.comments + 3 * t.metrics.shares + t.metrics.reach / 100));

  return (
    <>
      <div className="page-title row">
        <div>
          <span className="eyebrow overline">mysm / {tx("Recorded performance")}</span>
          <h2>{tx("Analytics")}</h2>
          <p className="muted">{tx("Results from your published posts.")}</p>
        </div>
      </div>
      <p className="methodology-note">{tx("These are manually recorded post results. Simulated audience scores live separately in the Audience Lab.")}</p>
      <div className="stat-grid">
        <div className="stat-card">
          <span className="stat-ico"><Icon name="chart" size={18} /></span>
          <div><span className="stat-label">{tx("Total reach")}</span><strong className="stat-value">{totals.reach.toLocaleString()}</strong></div>
        </div>
        <div className="stat-card">
          <span className="stat-ico"><Icon name="target" size={18} /></span>
          <div><span className="stat-label">{tx("Total engagement")}</span><strong className="stat-value">{totals.engagement.toLocaleString()}</strong></div>
        </div>
        <div className="stat-card">
          <span className="stat-ico"><Icon name="pen" size={18} /></span>
          <div><span className="stat-label">{tx("Posts measured")}</span><strong className="stat-value">{insights.measuredPosts}</strong></div>
        </div>
        <div className="stat-card">
          <span className="stat-ico"><Icon name="wand" size={18} /></span>
          <div><span className="stat-label">{tx("AI calls")}</span><strong className="stat-value">{usage.calls}</strong></div>
        </div>
      </div>
      <div className="card">
        <div className="card-head"><h3><Icon name="chart" />{tx("Top posts")}</h3></div>
        {insights.topPosts.length === 0 ? (
          <Empty icon="chart" title={tx("No results yet")}>{tx("Publish a post, then record its results from the Content Studio.")}</Empty>
        ) : (
          <ul className="insight-list">
            {insights.topPosts.map((t, i) => {
              const score = t.metrics.likes + 2 * t.metrics.comments + 3 * t.metrics.shares + t.metrics.reach / 100;
              return (
                <li key={t.postId} className="insight">
                  <span className="rank">#{i + 1}</span>
                  <div className="insight-main">
                    <strong>{t.request}</strong>
                    <span className="muted small">
                      {t.channel ? tx(t.channel) : tx("default channel")} {tx("· reach")} {t.metrics.reach.toLocaleString()} · {t.metrics.likes} {tx("Likes")} · {t.metrics.comments} {tx("Comments")} · {t.metrics.shares} {tx("Shares")}
                      {t.metrics.notes ? tx(" · {v0}", { v0: t.metrics.notes }) : ""}
                      {t.externalUrl ? <> · <a href={t.externalUrl} target="_blank" rel="noreferrer">{tx("view post")}</a></> : null}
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
        <div className="card-head"><h3><Icon name="wand" />{tx("AI usage")}</h3></div>
        <dl className="facts">
          {Object.entries(usage.byModel).map(([model, m]) => (
            <div className="fact" key={model}>
              <dt>{model}</dt>
              <dd>{m.calls}{tx("calls ·")} {m.promptTokens.toLocaleString()}{tx("prompt tokens ·")} {m.completionTokens.toLocaleString()}{tx("completion tokens")}{m.errors ? tx(" · {v0} errors", { v0: m.errors }) : ""}</dd>
            </div>
          ))}
          {usage.calls === 0 && <div className="fact"><dt>{tx("No AI calls yet")}</dt><dd>{tx("Usage appears here once the AI runs.")}</dd></div>}
        </dl>
        <p className="muted small">{tx("Usage records describe model requests, not marketing effectiveness.")}</p>
      </div>
    </>
  );
}
