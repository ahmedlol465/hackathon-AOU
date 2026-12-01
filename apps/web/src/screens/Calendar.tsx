import { useEffect, useState } from "react";
import type { Business, CalendarEntry, Strategy } from "@aou/shared";
import { api } from "../api";
import type { BizData, Page } from "../data";
import { useAction } from "../hooks";
import { Empty, Icon, Loading, Soon } from "../ui";

export function nextMonday(from = new Date()): string {
  const d = new Date(Date.UTC(from.getFullYear(), from.getMonth(), from.getDate()));
  d.setUTCDate(d.getUTCDate() + (((8 - d.getUTCDay()) % 7) || 7));
  return d.toISOString().slice(0, 10);
}

const MONTH_NAME = (y: number, m: number) => new Date(Date.UTC(y, m, 1)).toLocaleString("en", { month: "long", year: "numeric", timeZone: "UTC" });
const CHAN = ["c0", "c1", "c2", "c3"];
const chanClass = (c: string) => CHAN[[...c].reduce((a, ch) => a + ch.charCodeAt(0), 0) % CHAN.length];

interface Month { y: number; m: number }
const parseMonth = (iso: string): Month => ({ y: Number(iso.slice(0, 4)), m: Number(iso.slice(5, 7)) - 1 });
const shift = (v: Month, by: number): Month => { const t = v.m + by; return { y: v.y + Math.floor(t / 12), m: ((t % 12) + 12) % 12 }; };

function MonthGrid({ entries, view }: { entries: CalendarEntry[]; view: Month }) {
  const daysInMonth = new Date(Date.UTC(view.y, view.m + 1, 0)).getUTCDate();
  const offset = new Date(Date.UTC(view.y, view.m, 1)).getUTCDay();
  const prevDays = new Date(Date.UTC(view.y, view.m, 0)).getUTCDate();
  const cells = Math.ceil((offset + daysInMonth) / 7) * 7;
  const byDate = new Map<string, CalendarEntry[]>();
  for (const e of entries) byDate.set(e.date, [...(byDate.get(e.date) ?? []), e]);
  const iso = (y: number, m: number, d: number) => `${y}-${String(m + 1).padStart(2, "0")}-${String(d).padStart(2, "0")}`;

  return (
    <div className="month">
      <div className="month-head">{["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((d) => <span key={d}>{d}</span>)}</div>
      <div className="month-grid">
        {Array.from({ length: cells }, (_, i) => {
          const day = i - offset + 1;
          let cell: { date: string; num: number; out: boolean };
          if (day < 1) { const p = shift(view, -1); cell = { date: iso(p.y, p.m, prevDays + day), num: prevDays + day, out: true }; }
          else if (day > daysInMonth) { const n = shift(view, 1); cell = { date: iso(n.y, n.m, day - daysInMonth), num: day - daysInMonth, out: true }; }
          else cell = { date: iso(view.y, view.m, day), num: day, out: false };
          const items = byDate.get(cell.date) ?? [];
          return (
            <div key={i} className={`day${cell.out ? " out" : ""}`}>
              <span className="day-num">{cell.num}</span>
              {items.map((e) => (
                <span key={e.id} className={`cal-pill ${chanClass(e.channel)}${e.status === "approved" ? "" : " draft"}`} title={`${e.topic} (${e.channel})`}>
                  {e.topic}
                </span>
              ))}
            </div>
          );
        })}
      </div>
    </div>
  );
}

function EntryRow({ e, strategy, onSaved }: { e: CalendarEntry; strategy: Strategy; onSaved: (n: CalendarEntry) => void }) {
  const [editing, setEditing] = useState(false);
  const [topic, setTopic] = useState(e.topic);
  const [date, setDate] = useState(e.date);
  const [channel, setChannel] = useState(e.channel);
  const [pillar, setPillar] = useState(e.pillar);
  const { busy, error, run } = useAction();
  const locked = e.status === "approved";

  const save = async () => {
    const n = await run(() => api.editEntry(e.id, { topic, date, channel, pillar }));
    if (n) { onSaved(n); setEditing(false); }
  };
  if (!editing) {
    return (<tr><td className="date" data-label="Date">{e.date}</td><td data-label="Channel"><span className="badge brand">{e.channel}</span></td><td data-label="Pillar">{e.pillar}</td><td data-label="Topic">{e.topic}</td><td data-label="">{locked ? <span className="badge ok">approved</span> : <button className="link" onClick={() => setEditing(true)}>Edit</button>}</td></tr>);
  }
  return (
    <tr className="editing">
      <td data-label="Date"><input type="date" value={date} onChange={(x) => setDate(x.target.value)} aria-label="Date" /></td>
      <td data-label="Channel"><select value={channel} onChange={(x) => setChannel(x.target.value)} aria-label="Channel">{strategy.channels.map((c) => <option key={c}>{c}</option>)}</select></td>
      <td data-label="Pillar"><select value={pillar} onChange={(x) => setPillar(x.target.value)} aria-label="Pillar">{strategy.pillars.map((p) => <option key={p.name}>{p.name}</option>)}</select></td>
      <td data-label="Topic"><input value={topic} onChange={(x) => setTopic(x.target.value)} aria-label="Topic" maxLength={300} />{error && <span role="alert" className="error"> {error}</span>}</td>
      <td data-label=""><button onClick={save} disabled={busy || !topic.trim()}>Save</button> <button className="link" onClick={() => setEditing(false)}>Cancel</button></td>
    </tr>
  );
}

export function CalendarPage({ business, d, refresh, go }: { business: Business; d: BizData; refresh: () => Promise<void>; go: (p: Page) => void }) {
  const [start, setStart] = useState(nextMonday());
  const [weeks, setWeeks] = useState(4);
  const [view, setView] = useState<Month | null>(null);
  const { busy, error, run } = useAction();

  const entries = d.calendar;
  const strategy = d.strategy?.strategy ?? null;
  useEffect(() => { if (!view && entries.length > 0) setView(parseMonth(entries[0]!.date)); }, [entries, view]);

  if (!d.loaded) return <Loading />;
  const strategyApproved = d.strategy?.status === "approved";
  if (!strategyApproved && entries.length === 0) {
    return (
      <Empty icon="cal" title="Approve the strategy first">
        <p>Then the AI can plan your calendar.</p>
        <button onClick={() => go("strategy")}>Go to Strategy</button>
      </Empty>
    );
  }

  const generate = async () => { if (await run(() => api.makeCalendar(business.id, start, weeks))) await refresh(); };
  const approve = async () => { if (await run(() => api.approveCalendar(business.id))) { await refresh(); go("studio"); } };

  if (entries.length === 0) {
    return (
      <div className="card hero">
        <div className="card-head"><h3><Icon name="cal" /> Marketing calendar</h3></div>
        <p className="lead">The AI plans {weeks} {weeks === 1 ? "week" : "weeks"} of posts from your approved strategy, starting {start}.</p>
        {error && <p role="alert" className="error">{error}</p>}
        <div className="actions" style={{ marginTop: 0 }}>
          <button onClick={generate} disabled={busy || !start}>{busy ? "Planning..." : "Generate calendar"}</button>
        </div>
        <details className="more">
          <summary>Change start date or length</summary>
          <div className="inline">
            <label>Start date<input type="date" value={start} onChange={(e) => setStart(e.target.value)} /></label>
            <label>Weeks<select value={weeks} onChange={(e) => setWeeks(Number(e.target.value))}>{[1, 2, 3, 4].map((n) => <option key={n}>{n}</option>)}</select></label>
          </div>
        </details>
      </div>
    );
  }

  const approved = entries.every((e) => e.status === "approved");
  return (
    <>
      <div className="page-title row">
        <div>
          <h2>Content Calendar</h2>
          <p className="muted">Plan, organize and manage your marketing content.</p>
        </div>
        <div className="actions" style={{ margin: 0 }}>
          <span className="soon-wrap"><button className="secondary" disabled title="Coming soon">Export</button><Soon /></span>
          <button onClick={() => go("studio")}><Icon name="plus" size={15} /> Add Content</button>
        </div>
      </div>
      {error && <p role="alert" className="error">{error}</p>}
      <div className="card">
        <div className="cal-toolbar">
          <div className="month-nav">
            <button className="icon-btn" onClick={() => setView(shift(view ?? parseMonth(entries[0]!.date), -1))} aria-label="Previous month"><Icon name="arrow" size={15} /></button>
            <strong>{MONTH_NAME((view ?? parseMonth(entries[0]!.date)).y, (view ?? parseMonth(entries[0]!.date)).m)}</strong>
            <button className="icon-btn flip" onClick={() => setView(shift(view ?? parseMonth(entries[0]!.date), 1))} aria-label="Next month"><Icon name="arrow" size={15} /></button>
          </div>
          <div className="seg" role="tablist" aria-label="Calendar view">
            <button className="seg-item active" role="tab" aria-selected="true">Month</button>
            <button className="seg-item" role="tab" disabled title="Coming soon">Week <Soon /></button>
            <button className="seg-item" role="tab" disabled title="Coming soon">List <Soon /></button>
          </div>
        </div>
        <MonthGrid entries={entries} view={view ?? parseMonth(entries[0]!.date)} />
      </div>
      <div className="card">
        <div className="card-head">
          <h3><Icon name="pen" /> All entries</h3>
          <span className={approved ? "badge ok" : "badge warn"}>{approved ? "approved" : "draft"}</span>
        </div>
        <table>
          <thead><tr><th>Date</th><th>Channel</th><th>Pillar</th><th>Topic</th><th /></tr></thead>
          <tbody>{entries.map((e) => (<EntryRow key={e.id} e={e} strategy={strategy!} onSaved={() => void refresh()} />))}</tbody>
        </table>
        {!approved && (
          <div className="actions">
            <button onClick={approve} disabled={busy}>Approve calendar</button>
            <button className="secondary" onClick={generate} disabled={busy}>Regenerate</button>
          </div>
        )}
      </div>
    </>
  );
}
