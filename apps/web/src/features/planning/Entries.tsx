import { useI18n } from "../../shared/i18n";
import { planningApi } from "./planning.api";
import { useState } from "react";
import type { Business, CalendarEntry, Strategy } from "@aou/shared";

import { useAction } from "../../shared/hooks/useAction";
import { Icon, Soon } from "../../shared/ui";
import type { Page } from "../../shared/model/workspace";
import { nextMonday } from "./CalendarGrid";

function EntryRow({ e, strategy, onSaved }: { e: CalendarEntry; strategy: Strategy; onSaved: () => void }) {
  const { tx } = useI18n();
  const [editing, setEditing] = useState(false);
  const [topic, setTopic] = useState(e.topic);
  const [date, setDate] = useState(e.date);
  const [channel, setChannel] = useState(e.channel);
  const [pillar, setPillar] = useState(e.pillar);
  const { busy, error, run } = useAction();
  const locked = e.status === "approved";

  const save = async () => {
    const n = await run(() => planningApi.editEntry(e.id, { topic, date, channel, pillar }));
    if (n) { onSaved(); setEditing(false); }
  };
  if (!editing) {
    return (<tr><td className="date" data-label={tx("Date")}>{e.date}</td><td data-label={tx("Channel")}><span className="badge brand">{tx(e.channel)}</span></td><td data-label={tx("Pillar")}>{e.pillar}</td><td data-label={tx("Topic")}>{e.topic}</td><td data-label="">{locked ? <span className="badge ok">{tx("approved")}</span> : <button className="link" onClick={() => setEditing(true)}>{tx("Edit")}</button>}</td></tr>);
  }
  return (
    <tr className="editing">
      <td data-label={tx("Date")}><input type="date" value={date} onChange={(x) => setDate(x.target.value)} aria-label={tx("Date")} /></td>
      <td data-label={tx("Channel")}><select value={channel} onChange={(x) => setChannel(x.target.value)} aria-label={tx("Channel")}>{strategy.channels.map((c) => <option key={c} value={c}>{tx(c)}</option>)}</select></td>
      <td data-label={tx("Pillar")}><select value={pillar} onChange={(x) => setPillar(x.target.value)} aria-label={tx("Pillar")}>{strategy.pillars.map((p) => <option key={p.name}>{p.name}</option>)}</select></td>
      <td data-label={tx("Topic")}><input value={topic} onChange={(x) => setTopic(x.target.value)} aria-label={tx("Topic")} maxLength={300} />{error && <span role="alert" className="error"> {error}</span>}</td>
      <td data-label=""><button onClick={save} disabled={busy || !topic.trim()}>{tx("Save")}</button> <button className="link" onClick={() => setEditing(false)}>{tx("Cancel")}</button></td>
    </tr>
  );
}

/** The planned entries with edit, approve and replan actions. Approving hands off to the studio. */
export function EntriesCard({ business, entries, strategy, refresh, go }: { business: Business; entries: CalendarEntry[]; strategy: Strategy; refresh: () => Promise<void>; go: (p: Page) => void }) {
  const { tx } = useI18n();
  const { busy, error, run } = useAction();
  const [start, setStart] = useState(nextMonday());
  const [weeks, setWeeks] = useState(4);
  const approved = entries.every((e) => e.status === "approved");

  const approve = async () => { if (await run(() => planningApi.approveCalendar(business.id))) { await refresh(); go("studio"); } };
  const regenerate = async () => { if (await run(() => planningApi.makeCalendar(business.id, start, weeks))) await refresh(); };

  return (
    <div className="card">
      <div className="card-head">
        <h3><Icon name="pen" />{tx("All entries")}</h3>
        <span className="grow" />
        <span className="soon-wrap"><button className="secondary" disabled title={tx("Coming soon")}>{tx("Export")}</button><Soon /></span>
        <span className={approved ? "badge ok" : "badge warn"}>{approved ? tx("approved") : tx("draft")}</span>
      </div>
      <table>
        <thead><tr><th>{tx("Date")}</th><th>{tx("Channel")}</th><th>{tx("Pillar")}</th><th>{tx("Topic")}</th><th /></tr></thead>
        <tbody>{entries.map((e) => (<EntryRow key={e.id} e={e} strategy={strategy} onSaved={() => void refresh()} />))}</tbody>
      </table>
      {error && <p role="alert" className="error">{error}</p>}
      {!approved && (
        <>
          <div className="actions">
            <button onClick={approve} disabled={busy}>{tx("Approve calendar")}</button>
            <button className="secondary" onClick={regenerate} disabled={busy}>{tx("Regenerate")}</button>
          </div>
          <details className="more">
            <summary>{tx("Change start date or length before replanning")}</summary>
            <div className="inline">
              <label>{tx("Start date")}<input type="date" value={start} onChange={(e) => setStart(e.target.value)} /></label>
              <label>{tx("Weeks")}<select value={weeks} onChange={(e) => setWeeks(Number(e.target.value))}>{[1, 2, 3, 4].map((n) => <option key={n}>{n}</option>)}</select></label>
            </div>
          </details>
        </>
      )}
    </div>
  );
}
