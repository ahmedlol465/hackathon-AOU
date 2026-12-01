import type { Business } from "@aou/shared";
import { api } from "../api";
import type { BizData, Page } from "../data";
import { useAction } from "../hooks";
import { Empty, Icon, Loading } from "../ui";
import { fmtDate } from "./Dashboard";

export function Strategy({ business, d, refresh, go }: { business: Business; d: BizData; refresh: () => Promise<void>; go: (p: Page) => void }) {
  const { busy, error, run } = useAction();
  if (!d.loaded) return <Loading />;
  if (!d.profile) {
    return (
      <Empty icon="chat" title="Finish the interview first">
        <p>Once your brand profile is ready, the AI can propose a strategy.</p>
        <button onClick={() => go("business")}>Go to My Business</button>
      </Empty>
    );
  }

  const s = d.strategy;
  const generate = async () => { if (await run(() => api.makeStrategy(business.id))) await refresh(); };
  const approve = async () => { if (await run(() => api.approveStrategy(business.id))) { await refresh(); go("calendar"); } };

  if (!s) {
    return (
      <div className="card hero">
        <div className="card-head"><h3><Icon name="target" /> Marketing strategy</h3></div>
        <p className="lead">The AI will propose positioning, content pillars and channels from your brand profile.</p>
        {error && <p role="alert" className="error">{error}</p>}
        <button onClick={generate} disabled={busy}>{busy ? "Generating..." : "Generate strategy"}</button>
      </div>
    );
  }

  const st = s.strategy;
  const upcoming = [...d.calendar].sort((a, b) => a.date.localeCompare(b.date)).slice(0, 3);
  const checks: [string, string][] = [
    ["Key objectives", st.kpis.join(", ")],
    ["Target audience", d.profile.audience],
    ["Content pillars", st.pillars.map((p) => p.name).join(", ")],
  ];

  return (
    <>
      <div className="page-title row">
        <div>
          <h2>Marketing Strategy</h2>
          <p className="muted">A data-driven strategy tailored for {business.name}.</p>
        </div>
        <div className="actions" style={{ margin: 0 }}>
          {s.status === "draft" ? (
            <>
              <button className="secondary" onClick={generate} disabled={busy}>{busy ? "Working..." : "Regenerate"}</button>
              <button onClick={approve} disabled={busy}>Approve strategy</button>
            </>
          ) : (
            <>
              <span className="badge ok">approved</span>
              <button className="secondary" onClick={() => go("calendar")}>Continue to calendar</button>
            </>
          )}
        </div>
      </div>
      {error && <p role="alert" className="error">{error}</p>}
      <div className="strategy-grid">
        <div className="card" data-testid="strategy">
          <div className="card-head">
            <h3><Icon name="target" /> Strategy overview</h3>
            <span className={s.status === "approved" ? "badge ok" : "badge warn"}>{s.status}</span>
          </div>
          <p className="lead">{st.positioning}</p>
          <ul className="check-list">
            {checks.map(([k, v]) => (
              <li key={k}>
                <span className="tick"><Icon name="check" size={12} /></span>
                <div><strong>{k}</strong><p className="muted">{v}</p></div>
              </li>
            ))}
          </ul>
          <div className="pillars">
            {st.pillars.map((p) => (<div className="pillar" key={p.name}><strong>{p.name}</strong><p>{p.description}</p></div>))}
          </div>
          <dl className="facts">
            <div className="fact"><dt>Channels</dt><dd><span className="chips">{st.channels.map((c) => <span key={c} className="badge brand">{c}</span>)}</span></dd></div>
            <div className="fact"><dt>Posts per week</dt><dd>{st.postsPerWeek}</dd></div>
          </dl>
        </div>
        <div className="card">
          <div className="card-head"><h3><Icon name="cal" /> Marketing calendar</h3></div>
          {upcoming.length === 0 ? (
            <p className="muted">No calendar yet. Approve the strategy, then generate one.</p>
          ) : (
            <ul className="up-list">
              {upcoming.map((e) => (
                <li key={e.id}>
                  <span className="up-date">{fmtDate(e.date)}</span>
                  <span className="grow"><strong>{e.topic}</strong><small className="muted">{e.pillar}</small></span>
                  <span className="badge brand">{e.channel}</span>
                </li>
              ))}
            </ul>
          )}
          <button className="link" onClick={() => go("calendar")}>View full calendar</button>
        </div>
      </div>
    </>
  );
}
