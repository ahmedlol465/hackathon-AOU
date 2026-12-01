import { useEffect, useState } from "react";
import type { Business, StoredStrategy } from "@aou/shared";
import { api } from "../api";
import { useAction } from "../hooks";
import { Empty, Icon, Loading } from "../ui";

export function StrategyStep({ business, hasProfile, onChanged, onContinue }: { business: Business; hasProfile: boolean; onChanged: () => Promise<unknown>; onContinue: () => void }) {
  const [s, setS] = useState<StoredStrategy | null | undefined>(undefined);
  const { busy, error, run } = useAction();

  useEffect(() => { api.strategy(business.id).then(setS, () => setS(null)); }, [business.id]);

  if (!hasProfile) return <Empty icon="chat" title="Finish the interview first">Once your brand profile is ready, the AI can propose a strategy.</Empty>;
  if (s === undefined) return <Loading />;

  const generate = async () => { const r = await run(() => api.makeStrategy(business.id)); if (r) setS(r); };
  const approve = async () => { const r = await run(() => api.approveStrategy(business.id)); if (r) { setS(r); await onChanged(); onContinue(); } };

  if (!s) return (<div className="card hero"><div className="card-head"><h3><Icon name="target" /> Marketing strategy</h3></div><p className="lead">The AI will propose positioning, content pillars and channels from your brand profile.</p>{error && <p role="alert" className="error">{error}</p>}<button onClick={generate} disabled={busy}>{busy ? "Generating..." : "Generate strategy"}</button></div>);

  const st = s.strategy;
  return (
    <>
      <div className="card" data-testid="strategy">
        <div className="card-head"><h3><Icon name="target" /> Marketing strategy</h3><span className={s.status === "approved" ? "badge ok" : "badge warn"}>{s.status}</span></div>
        <p className="lead">{st.positioning}</p>
        <p className="k muted" style={{ fontWeight: 600, marginBottom: 0 }}>Content pillars</p>
        <div className="pillars">{st.pillars.map((p) => (<div className="pillar" key={p.name}><strong>{p.name}</strong><p>{p.description}</p></div>))}</div>
        <div className="stats">
          <div className="stat"><b>{st.postsPerWeek}</b><span>Posts per week</span></div>
          <div className="stat"><b>{st.channels.length}</b><span>Channels</span></div>
          <div className="stat"><b>{st.kpis.length}</b><span>KPIs</span></div>
        </div>
        <dl className="facts">
          <div className="fact"><dt>Channels</dt><dd><span className="chips">{st.channels.map((c) => <span key={c} className="badge brand">{c}</span>)}</span></dd></div>
          <div className="fact"><dt>KPIs</dt><dd>{st.kpis.join(", ")}</dd></div>
        </dl>
      </div>
      {error && <p role="alert" className="error">{error}</p>}
      <div className="actions">
        {s.status === "draft" ? (<><button onClick={approve} disabled={busy}>Approve strategy</button><button className="secondary" onClick={generate} disabled={busy}>Regenerate</button></>) : (<button onClick={onContinue}>Continue to calendar</button>)}
      </div>
    </>
  );
}
