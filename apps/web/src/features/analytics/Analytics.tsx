import { analyticsApi } from "./analytics.api";
import { useEffect, useState } from "react";
import type { Business } from "@aou/shared";

import { Empty, Icon, Loading, Soon } from "../../shared/ui";
import { errorMessage } from "../../shared/api/http";

type Insights = Awaited<ReturnType<typeof analyticsApi.insights>>;
type Usage = Awaited<ReturnType<typeof analyticsApi.usage>>;

export function Analytics({ business }: { business: Business | null }) {
  const [insights, setInsights] = useState<Insights | null>(null);
  const [usage, setUsage] = useState<Usage | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (!business) return;
    setInsights(null);
    void Promise.all([analyticsApi.insights(business.id), analyticsApi.usage(business.id)])
      .then(([i, u]) => { setInsights(i); setUsage(u); })
      .catch((e) => setError(errorMessage(e)));
  }, [business]);

  if (!business) return <Empty icon="chart" title="No business yet">Create a business first.</Empty>;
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
          <h2>Analytics</h2>
          <p className="muted">Results from your published posts.</p>
        </div>
        <span className="soon-wrap">
          <select disabled aria-label="Date range (coming soon)" title="Coming soon"><option>Last 30 days</option></select>
          <Soon />
        </span>
      </div>
      <div className="stat-grid">
        <div className="stat-card">
          <span className="stat-ico"><Icon name="chart" size={18} /></span>
          <div><span className="stat-label">Total reach</span><strong className="stat-value">{totals.reach.toLocaleString()}</strong></div>
        </div>
        <div className="stat-card">
          <span className="stat-ico"><Icon name="target" size={18} /></span>
          <div><span className="stat-label">Total engagement</span><strong className="stat-value">{totals.engagement.toLocaleString()}</strong></div>
        </div>
        <div className="stat-card">
          <span className="stat-ico"><Icon name="pen" size={18} /></span>
          <div><span className="stat-label">Posts measured</span><strong className="stat-value">{insights.measuredPosts}</strong></div>
        </div>
        <div className="stat-card">
          <span className="stat-ico"><Icon name="wand" size={18} /></span>
          <div><span className="stat-label">AI calls</span><strong className="stat-value">{usage.calls}</strong></div>
        </div>
      </div>
      <div className="card">
        <div className="card-head"><h3><Icon name="chart" /> Top posts</h3></div>
        {insights.topPosts.length === 0 ? (
          <Empty icon="chart" title="No results yet">Publish a post, then record its results from the Content Studio.</Empty>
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
                      {t.channel ?? "default"} · reach {t.metrics.reach.toLocaleString()} · {t.metrics.likes} likes · {t.metrics.comments} comments · {t.metrics.shares} shares
                      {t.metrics.notes ? ` · ${t.metrics.notes}` : ""}
                      {t.externalUrl ? <> · <a href={t.externalUrl} target="_blank" rel="noreferrer">view post</a></> : null}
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
        <div className="card-head"><h3><Icon name="wand" /> AI usage</h3></div>
        <dl className="facts">
          {Object.entries(usage.byModel).map(([model, m]) => (
            <div className="fact" key={model}>
              <dt>{model}</dt>
              <dd>{m.calls} calls · {m.promptTokens.toLocaleString()} prompt tokens · {m.completionTokens.toLocaleString()} completion tokens{m.errors ? ` · ${m.errors} errors` : ""}</dd>
            </div>
          ))}
          {usage.calls === 0 && <div className="fact"><dt>No AI calls yet</dt><dd>Usage appears here once the AI runs.</dd></div>}
        </dl>
        <p className="muted small">Charts, audience and revenue views <Soon /></p>
      </div>
    </>
  );
}
