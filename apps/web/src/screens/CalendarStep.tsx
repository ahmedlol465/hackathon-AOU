import { useCallback, useEffect, useState } from "react";
import type { Business, CalendarEntry, Strategy } from "@aou/shared";
import { api } from "../api";
import { useAction } from "../hooks";
import { Empty, Icon, Loading } from "../ui";

export function nextMonday(from = new Date()): string {
  const d = new Date(Date.UTC(from.getFullYear(), from.getMonth(), from.getDate()));
  d.setUTCDate(d.getUTCDate() + (((8 - d.getUTCDay()) % 7) || 7));
  return d.toISOString().slice(0, 10);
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

export function CalendarStep({ business, strategyApproved, onChanged, onContinue }: { business: Business; strategyApproved: boolean; onChanged: () => Promise<unknown>; onContinue: () => void }) {
  const [entries, setEntries] = useState<CalendarEntry[] | null>(null);
  const [strategy, setStrategy] = useState<Strategy | null>(null);
  const [start, setStart] = useState(nextMonday());
  const [weeks, setWeeks] = useState(4);
  const { busy, error, run } = useAction();

  const load = useCallback(async () => {
    setEntries(await api.calendar(business.id).catch(() => []));
    setStrategy((await api.strategy(business.id).catch(() => null))?.strategy ?? null);
  }, [business.id]);
  useEffect(() => { void load(); }, [load]);

  if (!strategyApproved) return <Empty icon="cal" title="Approve the strategy first">Then the AI can plan your calendar.</Empty>;
  if (!entries || !strategy) return <Loading />;

  const generate = async () => { const r = await run(() => api.makeCalendar(business.id, start, weeks)); if (r) setEntries(r); };
  const approve = async () => { const r = await run(() => api.approveCalendar(business.id)); if (r) { await load(); await onChanged(); onContinue(); } };
  const approved = entries.length > 0 && entries.every((e) => e.status === "approved");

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
  return (
    <>
      <div className="card">
        <div className="card-head"><h3><Icon name="cal" /> Marketing calendar</h3><span className={approved ? "badge ok" : "badge warn"}>{approved ? "approved" : "draft"}</span></div>
        <table><thead><tr><th>Date</th><th>Channel</th><th>Pillar</th><th>Topic</th><th /></tr></thead>
          <tbody>{entries.map((e) => (<EntryRow key={e.id} e={e} strategy={strategy} onSaved={(n) => setEntries((l) => l!.map((x) => (x.id === n.id ? n : x)))} />))}</tbody></table>
      </div>
      {error && <p role="alert" className="error">{error}</p>}
      <div className="actions">
        {approved ? <button onClick={onContinue}>Continue to posts</button> : (<><button onClick={approve} disabled={busy}>Approve calendar</button><button className="secondary" onClick={generate} disabled={busy}>Regenerate</button></>)}
      </div>
    </>
  );
}
