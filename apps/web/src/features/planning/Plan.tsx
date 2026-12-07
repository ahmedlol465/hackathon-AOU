import { useI18n } from "../../shared/i18n";
import { planningApi } from "./planning.api";
import { useState } from "react";
import type { Business } from "@aou/shared";

import type { BizData, Page } from "../../shared/model/workspace";
import { useAction } from "../../shared/hooks/useAction";
import { Icon, Loading } from "../../shared/ui";
import { Locked } from "../../shared/ui/Locked";
import { CalendarCard, nextMonday } from "./CalendarGrid";
import { EntriesCard } from "./Entries";
import { errorMessage } from "../../shared/api/http";

/** Shown when the strategy is approved but no calendar exists yet (or auto-planning failed). */
function CalendarSetup({ planning, error, onPlan }: { planning: boolean; error: string | null; onPlan: (start: string, weeks: number) => Promise<void> }) {
  const { tx } = useI18n();
  const [start, setStart] = useState(nextMonday());
  const [weeks, setWeeks] = useState(4);
  return (
    <div className="card">
      <div className="card-head"><h3><Icon name="cal" />{tx("Content calendar")}</h3></div>
      <p className="lead">{tx("The AI plans")} {weeks} {weeks === 1 ? tx("Week") : tx("Weeks")} {tx("of posts from your approved strategy, starting")} {start}.</p>
      {error && <p role="alert" className="error">{error}</p>}
      <div className="actions" style={{ marginTop: 0 }}>
        <button onClick={() => void onPlan(start, weeks)} disabled={planning || !start}>{planning ? tx("Planning...") : tx("Generate calendar")}</button>
      </div>
      <details className="more">
        <summary>{tx("Change start date or length")}</summary>
        <div className="inline">
          <label>{tx("Start date")}<input type="date" value={start} onChange={(e) => setStart(e.target.value)} /></label>
          <label>{tx("Weeks")}<select value={weeks} onChange={(e) => setWeeks(Number(e.target.value))}>{[1, 2, 3, 4].map((n) => <option key={n}>{n}</option>)}</select></label>
        </div>
      </details>
    </div>
  );
}

/** One page holding the strategy and the calendar together: calendar on the left, strategy on the right. */
export function Plan({ business, d, refresh, go }: { business: Business; d: BizData; refresh: () => Promise<void>; go: (p: Page) => void }) {
  const { tx } = useI18n();
  const { busy, error, run } = useAction();
  const [planning, setPlanning] = useState(false);
  const [calError, setCalError] = useState<string | null>(null);

  if (!d.loaded) return <Loading />;
  if (!d.profile) return <Locked d={d} need="profile" title={tx("Your plan")} go={go} />;

  const s = d.strategy;
  const entries = d.calendar;

  const generateStrategy = async () => { if (await run(() => planningApi.makeStrategy(business.id))) await refresh(); };

  const planCalendar = async (start: string, weeks: number) => {
    setCalError(null);
    setPlanning(true);
    try { await planningApi.makeCalendar(business.id, start, weeks); await refresh(); }
    catch (e) { setCalError(errorMessage(e)); }
    finally { setPlanning(false); }
  };

  // Approving the strategy plans the calendar right away, so the left side fills in without another click.
  const approveStrategy = async () => {
    if (!(await run(() => planningApi.approveStrategy(business.id)))) return;
    await planCalendar(nextMonday(), 4);
  };

  if (!s) {
    return (
      <div className="card hero">
        <div className="card-head"><h3><Icon name="target" />{tx("Your marketing plan")}</h3></div>
        <p className="lead">{tx("The AI will propose positioning, content pillars and channels from your brand profile.")}</p>
        {error && <p role="alert" className="error">{error}</p>}
        <button onClick={generateStrategy} disabled={busy}>{busy ? tx("Generating...") : tx("Generate strategy")}</button>
      </div>
    );
  }

  const st = s.strategy;
  const approved = entries.length > 0 && entries.every((e) => e.status === "approved");
  const checks: [string, string][] = [
    [tx("Key objectives"), st.kpis.join(", ")],
    [tx("Target audience"), d.profile.audience],
    [tx("Content pillars"), st.pillars.map((p) => p.name).join(", ")],
  ];

  return (
    <>
      <div className="page-title row">
        <div>
          <span className="eyebrow overline">02 / {tx("Strategy & planning")}</span>
          <h2>{tx("Your Plan")}</h2>
          <p className="muted">{tx("Strategy, calendar and content plan for")} {business.name}.</p>
        </div>
        <div className="actions title-actions">
          {s.status === "draft" ? (
            <>
              <button className="secondary" onClick={generateStrategy} disabled={busy || planning}>{busy ? tx("Working...") : tx("Regenerate")}</button>
              <button onClick={approveStrategy} disabled={busy || planning}>{planning ? tx("Planning your calendar...") : busy ? tx("Working...") : tx("Approve strategy")}</button>
            </>
          ) : approved ? (
            <>
              <span className="badge ok">{tx("approved")}</span>
              <button onClick={() => go("studio")}><Icon name="plus" size={15} />{tx("Add Content")}</button>
            </>
          ) : null}
        </div>
      </div>
      {error && <p role="alert" className="error">{error}</p>}
      <div className="plan-grid">
        <div className="plan-cal">
          {entries.length > 0 ? (
            <CalendarCard entries={entries} />
          ) : s.status === "approved" ? (
            <CalendarSetup planning={planning} error={calError} onPlan={planCalendar} />
          ) : (
            <div className="card plan-cal-empty">
              <div className="card-head"><h3><Icon name="cal" />{tx("Content calendar")}</h3></div>
              {planning ? (
                <p className="muted">{tx("Planning your calendar...")}</p>
              ) : (
                <p className="muted">{tx("Approve the strategy and your calendar appears here, showing how your content is posted.")}</p>
              )}
            </div>
          )}
        </div>
        <div className="card" data-testid="strategy">
          <div className="card-head">
            <h3><Icon name="target" />{tx("Strategy overview")}</h3>
            <span className={s.status === "approved" ? "badge ok" : "badge warn"}>{tx(s.status)}</span>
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
            <div className="fact"><dt>{tx("Channels")}</dt><dd><span className="chips">{st.channels.map((c) => <span key={c} className="badge brand">{tx(c)}</span>)}</span></dd></div>
            <div className="fact"><dt>{tx("Posts per week")}</dt><dd>{st.postsPerWeek}</dd></div>
          </dl>
        </div>
      </div>
      {entries.length > 0 && <EntriesCard business={business} entries={entries} strategy={st} refresh={refresh} go={go} />}
    </>
  );
}
