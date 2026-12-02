import { useState } from "react";
import type { CalendarEntry } from "@aou/shared";
import { Icon, Soon } from "../../ui";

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

/** Month calendar with navigation, showing how the content is posted. */
export function CalendarCard({ entries }: { entries: CalendarEntry[] }) {
  const [view, setView] = useState<Month>(() => parseMonth(entries[0]!.date));
  return (
    <div className="card plan-cal-card" data-testid="calendar">
      <div className="cal-toolbar">
        <div className="month-nav">
          <button className="icon-btn" onClick={() => setView(shift(view, -1))} aria-label="Previous month"><Icon name="arrow" size={15} /></button>
          <strong>{MONTH_NAME(view.y, view.m)}</strong>
          <button className="icon-btn flip" onClick={() => setView(shift(view, 1))} aria-label="Next month"><Icon name="arrow" size={15} /></button>
        </div>
        <div className="seg" role="tablist" aria-label="Calendar view">
          <button className="seg-item active" role="tab" aria-selected="true">Month</button>
          <button className="seg-item" role="tab" disabled title="Coming soon">Week <Soon /></button>
          <button className="seg-item" role="tab" disabled title="Coming soon">List <Soon /></button>
        </div>
      </div>
      <MonthGrid entries={entries} view={view} />
    </div>
  );
}
