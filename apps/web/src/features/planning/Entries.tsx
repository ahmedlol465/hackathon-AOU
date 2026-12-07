import { planningApi } from "./planning.api";
import { useState } from "react";
import type { Business, CalendarEntry, Strategy } from "@aou/shared";

import { useAction } from "../../shared/hooks/useAction";
import { Icon, Soon } from "../../shared/ui";
import type { Page } from "../../shared/model/workspace";
import { nextMonday } from "./CalendarGrid";
import { t } from "../../shared/i18n";

function EntryRow({ e, strategy, onSaved }: { e: CalendarEntry; strategy: Strategy; onSaved: () => void }) {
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
    return (<tr><td className="date" data-label={t("Date")}>{e.date}</td><td data-label={t("Channel")}><span className="badge brand">{e.channel}</span></td><td data-label={t("Pillar")}>{e.pillar}</td><td data-label={t("Topic")}>{e.topic}</td><td data-label="">{locked ? <span className="badge ok">{t("approved")}</span> : <button className="link" onClick={() => setEditing(true)}>{t("Edit")}</button>}</td></tr>);
  }
  return (
    <tr className="editing">
      <td data-label={t("Date")}><input type="date" value={date} onChange={(x) => setDate(x.target.value)} aria-label={t("Date")} /></td>
      <td data-label={t("Channel")}><select value={channel} onChange={(x) => setChannel(x.target.value)} aria-label={t("Channel")}>{strategy.channels.map((c) => <option key={c}>{c}</option>)}</select></td>
      <td data-label={t("Pillar")}><select value={pillar} onChange={(x) => setPillar(x.target.value)} aria-label={t("Pillar")}>{strategy.pillars.map((p) => <option key={p.name}>{p.name}</option>)}</select></td>
      <td data-label={t("Topic")}><input value={topic} onChange={(x) => setTopic(x.target.value)} aria-label={t("Topic")} maxLength={300} />{error && <span role="alert" className="error"> {error}</span>}</td>
      <td data-label=""><button onClick={save} disabled={busy || !topic.trim()}>{t("Save")}</button> <button className="link" onClick={() => setEditing(false)}>{t("Cancel")}</button></td>
    </tr>
  );
}

/** The planned entries with edit, approve and replan actions. Approving hands off to the studio. */
export function EntriesCard({ business, entries, strategy, refresh, go }: { business: Business; entries: CalendarEntry[]; strategy: Strategy; refresh: () => Promise<void>; go: (p: Page) => void }) {
  const { busy, error, run } = useAction();
  const [start, setStart] = useState(nextMonday());
  const [weeks, setWeeks] = useState(4);
  const approved = entries.every((e) => e.status === "approved");

  const approve = async () => { if (await run(() => planningApi.approveCalendar(business.id))) { await refresh(); go("studio"); } };
  const regenerate = async () => { if (await run(() => planningApi.makeCalendar(business.id, start, weeks))) await refresh(); };

  return (
    <div className="card">
      <div className="card-head">
        <h3><Icon name="pen" /> {t("All entries")}</h3>
        <span className="grow" />
        <span className="soon-wrap"><button className="secondary" disabled title={t("Coming soon")}>{t("Export")}</button><Soon /></span>
        <span className={approved ? "badge ok" : "badge warn"}>{t(approved ? "approved" : "draft")}</span>
      </div>
      <table>
        <thead><tr><th>{t("Date")}</th><th>{t("Channel")}</th><th>{t("Pillar")}</th><th>{t("Topic")}</th><th /></tr></thead>
        <tbody>{entries.map((e) => (<EntryRow key={e.id} e={e} strategy={strategy} onSaved={() => void refresh()} />))}</tbody>
      </table>
      {error && <p role="alert" className="error">{error}</p>}
      {!approved && (
        <>
          <div className="actions">
            <button onClick={approve} disabled={busy}>{t("Approve calendar")}</button>
            <button className="secondary" onClick={regenerate} disabled={busy}>{t("Regenerate")}</button>
          </div>
          <details className="more">
            <summary>{t("Change start date or length before replanning")}</summary>
            <div className="inline">
              <label>{t("Start date")}<input type="date" value={start} onChange={(e) => setStart(e.target.value)} /></label>
              <label>{t("Weeks")}<select value={weeks} onChange={(e) => setWeeks(Number(e.target.value))}>{[1, 2, 3, 4].map((n) => <option key={n}>{n}</option>)}</select></label>
            </div>
          </details>
        </>
      )}
    </div>
  );
}
