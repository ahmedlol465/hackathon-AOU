import { planningApi } from "./planning.api";
import { useState } from "react";
import type { Business, CalendarEntry, Post } from "@aou/shared";

import type { BizData, Page } from "../../shared/model/workspace";
import { useAction } from "../../shared/hooks/useAction";
import { Icon, Loading } from "../../shared/ui";
import { Locked } from "../../shared/ui/Locked";
import { t } from "../../shared/i18n";
import { CalendarCard, nextMonday } from "./CalendarGrid";
import { StrategyEditor } from "./StrategyEditor";
import { DayDrawer } from "./DayDrawer";

const mondayOf = (iso: string) => {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
  return d.toISOString().slice(0, 10);
};

/**
 * How many posts each week of the plan holds. When the business has recorded results the
 * pace came from them; without results it is the strategy's rate, and it says so instead of
 * showing empty numbers.
 */
function PaceStrip({ entries, posts, base }: { entries: CalendarEntry[]; posts: Post[]; base: number }) {
  const planned = new Map<string, number>();
  for (const entry of entries) planned.set(mondayOf(entry.date), (planned.get(mondayOf(entry.date)) ?? 0) + 1);
  const published = new Map<string, number>();
  for (const post of posts) {
    if (!post.publishedAt) continue;
    const week = mondayOf(post.publishedAt.slice(0, 10));
    published.set(week, (published.get(week) ?? 0) + 1);
  }
  const measured = posts.some((post) => post.status === "published");
  return (
    <section className="card pace-strip" aria-label={t("Weekly pace")}>
      <div className="card-head">
        <div><span className="eyebrow overline">{t("Weekly pace")}</span>
          <p className="muted small">{measured ? t("Pace follows the results you recorded.") : t("Your strategy's plan of {n} a week, not measured results yet.", { n: base })}</p>
        </div>
      </div>
      <ul>
        {[...planned].sort(([a], [b]) => a.localeCompare(b)).map(([week, count]) => (
          <li key={week}>
            <span className="pace-week">{new Date(`${week}T00:00:00Z`).toLocaleDateString(undefined, { day: "numeric", month: "short", timeZone: "UTC" })}</span>
            <strong>{t("{n} planned", { n: count })}</strong>
            {published.get(week) ? <span className="muted small">{t("{n} published", { n: published.get(week)! })}</span> : null}
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Shown when the strategy is approved but no calendar exists yet (or auto-planning failed). */
function CalendarSetup({ planning, error, onPlan }: { planning: boolean; error: string | null; onPlan: (start: string, weeks: number) => Promise<void> }) {
  const [start, setStart] = useState(nextMonday());
  const [weeks, setWeeks] = useState(4);
  return (
    <div className="card">
      <div className="card-head"><h3><Icon name="cal" /> {t("Content calendar")}</h3></div>
      <p className="lead">{t("The AI plans {weeks} {unit} of posts from your approved strategy, starting {start}.", { weeks, unit: t(weeks === 1 ? "week" : "weeks"), start })}</p>
      {error && <p role="alert" className="error">{error}</p>}
      <div className="actions" style={{ marginTop: 0 }}>
        <button onClick={() => void onPlan(start, weeks)} disabled={planning || !start}>{t(planning ? "Planning..." : "Generate calendar")}</button>
      </div>
      <details className="more">
        <summary>{t("Change start date or length")}</summary>
        <div className="inline">
          <label>{t("Start date")}<input type="date" value={start} onChange={(e) => setStart(e.target.value)} /></label>
          <label>{t("Weeks")}<select value={weeks} onChange={(e) => setWeeks(Number(e.target.value))}>{[1, 2, 3, 4].map((n) => <option key={n}>{n}</option>)}</select></label>
        </div>
      </details>
    </div>
  );
}

/** One page holding the strategy and the calendar together: calendar on the left, strategy on the right. */
export function Plan({ business, d, refresh, go }: { business: Business; d: BizData; refresh: () => Promise<void>; go: (p: Page) => void }) {
  const { busy, error, run } = useAction();
  const [planning, setPlanning] = useState(false);
  const [calError, setCalError] = useState<string | null>(null);
  const [start, setStart] = useState(nextMonday());
  const [weeks, setWeeks] = useState(4);
  const [editingStrategy, setEditingStrategy] = useState(false);
  const [day, setDay] = useState<string | null>(null);

  if (!d.loaded) return <Loading />;
  if (!d.profile) return <Locked d={d} need="profile" title="Your plan" go={go} />;

  const s = d.strategy;
  const entries = d.calendar;

  const generateStrategy = async () => { if (await run(() => planningApi.makeStrategy(business.id))) await refresh(); };

  const planCalendar = async (startDate: string, length: number) => {
    setCalError(null);
    setPlanning(true);
    try { await planningApi.makeCalendar(business.id, startDate, length); await refresh(); }
    catch (e) { setCalError(e instanceof Error ? e.message : t("Could not plan the calendar")); }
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
        <div className="card-head"><h3><Icon name="target" /> {t("Your marketing plan")}</h3></div>
        <p className="lead">{t("The AI will propose positioning, content pillars and channels from your brand profile.")}</p>
        {error && <p role="alert" className="error">{error}</p>}
        <button onClick={generateStrategy} disabled={busy}>{t(busy ? "Generating..." : "Generate strategy")}</button>
      </div>
    );
  }

  const st = s.strategy;
  const approved = entries.length > 0 && entries.every((e) => e.status === "approved");
  const checks: [string, string][] = [
    [t("Key objectives"), st.kpis.join(", ")],
    [t("Target audience"), d.profile.audience],
    [t("Content pillars"), st.pillars.map((p) => p.name).join(", ")],
    ...(st.cadenceReason ? [[t("Pace"), `${st.postsPerWeek} / ${t("week")} - ${st.cadenceReason}`] as [string, string]] : []),
  ];

  const approveCalendar = async () => { if (await run(() => planningApi.approveCalendar(business.id))) { await refresh(); go("studio"); } };

  return (
    <>
      <div className="page-title row">
        <div>
          <h2>{t("Your Plan")}</h2>
          <p className="muted">{t("Strategy, calendar and content plan for {name}.", { name: business.name })}</p>
        </div>
        <div className="actions title-actions">
          {s.status === "draft" ? (
            <>
              <button className="secondary" onClick={generateStrategy} disabled={busy || planning}>{t(busy ? "Working..." : "Regenerate")}</button>
              <button onClick={approveStrategy} disabled={busy || planning}>{t(planning ? "Planning your calendar..." : busy ? "Working..." : "Approve strategy")}</button>
            </>
          ) : approved ? (
            <>
              <span className="badge ok">{t("approved")}</span>
              <button onClick={() => go("studio")}><Icon name="plus" size={15} /> {t("Add Content")}</button>
            </>
          ) : null}
        </div>
      </div>
      {error && <p role="alert" className="error">{error}</p>}
      <div className="plan-grid">
        <div className="plan-cal">
          {entries.length > 0 && <PaceStrip entries={entries} posts={d.posts} base={st.postsPerWeek} />}
          {entries.length > 0 ? (
            <CalendarCard
              entries={entries}
              onSelectDay={setDay}
              actions={approved ? <span className="badge ok">{t("approved")}</span> : (
                <>
                  <button onClick={approveCalendar} disabled={busy || planning}>{t("Approve calendar")}</button>
                  <details className="more cal-replan">
                    <summary>{t("Regenerate")}</summary>
                    <div className="inline">
                      <label>{t("Start date")}<input type="date" value={start} onChange={(e) => setStart(e.target.value)} /></label>
                      <label>{t("Weeks")}<select value={weeks} onChange={(e) => setWeeks(Number(e.target.value))}>{[1, 2, 3, 4].map((n) => <option key={n}>{n}</option>)}</select></label>
                      <button className="secondary" onClick={() => void planCalendar(start, weeks)} disabled={busy || planning}>{t(planning ? "Planning..." : "Regenerate")}</button>
                    </div>
                  </details>
                </>
              )}
            />
          ) : s.status === "approved" ? (
            <CalendarSetup planning={planning} error={calError} onPlan={planCalendar} />
          ) : (
            <div className="card plan-cal-empty">
              <div className="card-head"><h3><Icon name="cal" /> {t("Content calendar")}</h3></div>
              {planning ? (
                <p className="muted">{t("Planning your calendar...")}</p>
              ) : (
                <p className="muted">{t("Approve the strategy and your calendar appears here, showing how your content is posted.")}</p>
              )}
            </div>
          )}
        </div>
        {editingStrategy && s.status === "draft" ? (
          <StrategyEditor businessId={business.id} value={st} onSaved={async () => { setEditingStrategy(false); await refresh(); }} onCancel={() => setEditingStrategy(false)} />
        ) : (
        <div className="card" data-testid="strategy">
          <div className="card-head">
            <h3><Icon name="target" /> {t("Strategy overview")}</h3>
            <span className={s.status === "approved" ? "badge ok" : "badge warn"}>{t(s.status)}</span>
            {s.status === "draft" && <button className="link" onClick={() => setEditingStrategy(true)}>{t("Edit")}</button>}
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
            <div className="fact"><dt>{t("Channels")}</dt><dd><span className="chips">{st.channels.map((c) => <span key={c} className="badge brand">{c}</span>)}</span></dd></div>
            <div className="fact"><dt>{t("Posts per week")}</dt><dd>{st.postsPerWeek}</dd></div>
          </dl>
        </div>
        )}
      </div>
      {day && <DayDrawer businessId={business.id} date={day} entries={entries.filter((entry) => entry.date === day)} strategy={st} onClose={() => setDay(null)} onChanged={refresh} />}
    </>
  );
}
