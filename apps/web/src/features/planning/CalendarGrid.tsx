import { dateLocale, useI18n } from "../../shared/i18n";
import { useState } from "react";
import type { CalendarEntry } from "@aou/shared";
import { Icon } from "../../shared/ui";

export function nextMonday(from = new Date()): string {
  const d = new Date(Date.UTC(from.getFullYear(), from.getMonth(), from.getDate()));
  d.setUTCDate(d.getUTCDate() + (((8 - d.getUTCDay()) % 7) || 7));
  return d.toISOString().slice(0, 10);
}

const MONTH_NAME = (y: number, m: number) => new Date(Date.UTC(y, m, 1)).toLocaleString(dateLocale(), { month: "long", year: "numeric", timeZone: "UTC" });
const CHAN = ["c0", "c1", "c2", "c3"];
const chanClass = (c: string) => CHAN[[...c].reduce((a, ch) => a + ch.charCodeAt(0), 0) % CHAN.length];

interface Month { y: number; m: number }
const parseMonth = (iso: string): Month => ({ y: Number(iso.slice(0, 4)), m: Number(iso.slice(5, 7)) - 1 });
const shift = (v: Month, by: number): Month => { const t = v.m + by; return { y: v.y + Math.floor(t / 12), m: ((t % 12) + 12) % 12 }; };

function MonthGrid({ entries, view }: { entries: CalendarEntry[]; view: Month }) {
  const { tx } = useI18n();
  const daysInMonth = new Date(Date.UTC(view.y, view.m + 1, 0)).getUTCDate();
  const offset = new Date(Date.UTC(view.y, view.m, 1)).getUTCDay();
  const prevDays = new Date(Date.UTC(view.y, view.m, 0)).getUTCDate();
  const cells = Math.ceil((offset + daysInMonth) / 7) * 7;
  const byDate = new Map<string, CalendarEntry[]>();
  for (const e of entries) byDate.set(e.date, [...(byDate.get(e.date) ?? []), e]);
  const iso = (y: number, m: number, d: number) => `${y}-${String(m + 1).padStart(2, "0")}-${String(d).padStart(2, "0")}`;

  return (
    <div className="month">
      <div className="month-head">{[tx("Sun"), tx("Mon"), tx("Tue"), tx("Wed"), tx("Thu"), tx("Fri"), tx("Sat")].map((d) => <span key={d}>{d}</span>)}</div>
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
                <span key={e.id} className={`cal-pill ${chanClass(e.channel)}${e.status === "approved" ? "" : " draft"}`} title={tx("{v0} ({v1})", { v0: e.topic, v1: e.channel })}>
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

const DAY_MS = 86400000;
const toDate = (iso: string) => new Date(`${iso}T00:00:00Z`);
const toIso = (d: Date) => d.toISOString().slice(0, 10);
/** Sunday-start week, matching the month grid header. */
const startOfWeek = (iso: string) => { const d = toDate(iso); d.setUTCDate(d.getUTCDate() - d.getUTCDay()); return toIso(d); };
const shiftWeek = (iso: string, by: number) => toIso(new Date(toDate(iso).getTime() + by * 7 * DAY_MS));
const WEEK_LABEL = (start: string) => {
  const a = toDate(start);
  const b = new Date(a.getTime() + 6 * DAY_MS);
  const fmt = (d: Date, withYear: boolean) => d.toLocaleString(dateLocale(), { month: "short", day: "numeric", ...(withYear ? { year: "numeric" } : {}), timeZone: "UTC" });
  return `${fmt(a, false)} - ${fmt(b, true)}`;
};
const DAY_NAME = (iso: string) => toDate(iso).toLocaleString(dateLocale(), { weekday: "short", timeZone: "UTC" });

function WeekGrid({ entries, week }: { entries: CalendarEntry[]; week: string }) {
  const { tx } = useI18n();
  const byDate = new Map<string, CalendarEntry[]>();
  for (const e of entries) byDate.set(e.date, [...(byDate.get(e.date) ?? []), e]);
  return (
    <div className="month">
      <div className="month-grid week-grid">
        {Array.from({ length: 7 }, (_, i) => {
          const date = toIso(new Date(toDate(week).getTime() + i * DAY_MS));
          const items = byDate.get(date) ?? [];
          return (
            <div key={date} className="day week-day">
              <span className="day-num">{DAY_NAME(date)} {Number(date.slice(8, 10))}</span>
              {items.map((e) => (
                <span key={e.id} className={`cal-pill ${chanClass(e.channel)}${e.status === "approved" ? "" : " draft"}`} title={tx("{v0} ({v1}, {v2})", { v0: e.topic, v1: e.channel, v2: e.pillar })}>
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

function ListView({ entries }: { entries: CalendarEntry[] }) {
  const { tx } = useI18n();
  const sorted = [...entries].sort((a, b) => a.date.localeCompare(b.date));
  return (
    <ul className="plan-list">
      {sorted.map((e) => (
        <li key={e.id}>
          <span className="idea-date">{e.date}</span>
          <span className={`cal-pill ${chanClass(e.channel)}${e.status === "approved" ? "" : " draft"}`}>{tx(e.channel)}</span>
          <span className="plan-list-topic">{e.topic}<small className="muted"> {e.pillar}</small></span>
          <span className={e.status === "approved" ? "badge ok" : "badge warn"}>{e.status === "approved" ? tx("Approved") : tx("Draft")}</span>
        </li>
      ))}
    </ul>
  );
}

/** Content calendar with month, week and list views. */
export function CalendarCard({ entries }: { entries: CalendarEntry[] }) {
  const { tx } = useI18n();
  const [tab, setTab] = useState<"month" | "week" | "list">("month");
  const [view, setView] = useState<Month>(() => parseMonth(entries[0]!.date));
  const [week, setWeek] = useState<string>(() => startOfWeek(entries[0]!.date));
  const prev = () => (tab === "week" ? setWeek(shiftWeek(week, -1)) : setView(shift(view, -1)));
  const next = () => (tab === "week" ? setWeek(shiftWeek(week, 1)) : setView(shift(view, 1)));
  const label = tab === "week" ? WEEK_LABEL(week) : tab === "month" ? MONTH_NAME(view.y, view.m) : tx("All entries");
  const TABS = [["month", tx("Month")], ["week", tx("Week")], ["list", tx("List")]] as const;
  return (
    <div className="card plan-cal-card" data-testid="calendar">
      <div className="cal-toolbar">
        <div className="month-nav">
          {tab !== "list" && <button className="icon-btn" onClick={prev} aria-label={tab === "week" ? tx("Previous week") : tx("Previous month")}><Icon name="arrow" size={15} /></button>}
          <strong>{label}</strong>
          {tab !== "list" && <button className="icon-btn flip" onClick={next} aria-label={tab === "week" ? tx("Next week") : tx("Next month")}><Icon name="arrow" size={15} /></button>}
        </div>
        <div className="seg" role="tablist" aria-label={tx("Calendar view")}>
          {TABS.map(([key, name]) => (
            <button key={key} className={`seg-item${tab === key ? " active" : ""}`} role="tab" aria-selected={tab === key} onClick={() => setTab(key)}>{name}</button>
          ))}
        </div>
      </div>
      {tab === "month" && <MonthGrid entries={entries} view={view} />}
      {tab === "week" && <WeekGrid entries={entries} week={week} />}
      {tab === "list" && <ListView entries={entries} />}
    </div>
  );
}
