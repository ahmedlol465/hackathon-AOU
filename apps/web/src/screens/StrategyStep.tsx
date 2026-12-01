import { useEffect, useState } from "react";
import type { Business, StoredStrategy } from "@aou/shared";
import { api } from "../api";
import { useAction } from "../hooks";

export function StrategyStep({ business, hasProfile, onChanged, onContinue }: { business: Business; hasProfile: boolean; onChanged: () => Promise<unknown>; onContinue: () => void }) {
  const [s, setS] = useState<StoredStrategy | null | undefined>(undefined);
  const { busy, error, run } = useAction();

  useEffect(() => { api.strategy(business.id).then(setS, () => setS(null)); }, [business.id]);

  if (!hasProfile) return <p className="card">Finish the AI interview first, then the strategy can be generated.</p>;
  if (s === undefined) return <p className="muted">Loading...</p>;

  const generate = async () => { const r = await run(() => api.makeStrategy(business.id)); if (r) setS(r); };
  const approve = async () => { const r = await run(() => api.approveStrategy(business.id)); if (r) { setS(r); await onChanged(); } };

  if (!s) return (<div className="card"><h3>Marketing strategy</h3><p>The AI will propose positioning, content pillars and channels from your brand profile.</p>{error && <p role="alert" className="error">{error}</p>}<button onClick={generate} disabled={busy}>{busy ? "Generating..." : "Generate strategy"}</button></div>);

  const st = s.strategy;
  return (
    <>
      <div className="card" data-testid="strategy">
        <h3>Marketing strategy <span className={s.status === "approved" ? "badge ok" : "badge"}>{s.status}</span></h3>
        <p>{st.positioning}</p>
        <dl>
          <dt>Content pillars</dt><dd><ul>{st.pillars.map((p) => (<li key={p.name}><strong>{p.name}</strong>: {p.description}</li>))}</ul></dd>
          <dt>Channels</dt><dd>{st.channels.join(", ")}</dd>
          <dt>Posts per week</dt><dd>{st.postsPerWeek}</dd>
          <dt>KPIs</dt><dd>{st.kpis.join(", ")}</dd>
        </dl>
      </div>
      {error && <p role="alert" className="error">{error}</p>}
      <div className="actions">
        {s.status === "draft" ? (<><button onClick={approve} disabled={busy}>Approve strategy</button><button className="secondary" onClick={generate} disabled={busy}>Regenerate</button></>) : (<button onClick={onContinue}>Continue to calendar</button>)}
      </div>
    </>
  );
}
