import { useState } from "react";
import type { CalendarEntry, Strategy } from "@aou/shared";

import { useAction } from "../../shared/hooks/useAction";
import { Icon } from "../../shared/ui";
import { t } from "../../shared/i18n";
import { planningApi } from "./planning.api";

function EntryEditor({ entry, strategy, onSaved }: { entry: CalendarEntry; strategy: Strategy; onSaved: () => Promise<unknown> }) {
  const [draft, setDraft] = useState(entry);
  const { busy, error, run } = useAction();

  const save = async () => {
    if (!draft.topic.trim()) return;
    if (await run(() => planningApi.editEntry(entry.id, { date: draft.date, channel: draft.channel, pillar: draft.pillar, topic: draft.topic }))) await onSaved();
  };
  const remove = async () => {
    if (await run(() => planningApi.deleteEntry(entry.id))) await onSaved();
  };

  return (
    <article className="day-entry">
      <div className="day-entry-head">
        <span className={entry.status === "approved" ? "badge ok" : "badge warn"}>{t(entry.status === "approved" ? "Approved" : "Draft")}</span>
        {entry.usedByPostId && <span className="badge">{t("used in a post")}</span>}
        <button className="link" onClick={remove} disabled={busy}>{t("Delete")}</button>
      </div>
      <label>{t("Topic")}<input value={draft.topic} maxLength={300} onChange={(e) => setDraft((current) => ({ ...current, topic: e.target.value }))} /></label>
      <div className="grid-2">
        <label>{t("Date")}<input type="date" value={draft.date} onChange={(e) => setDraft((current) => ({ ...current, date: e.target.value }))} /></label>
        <label>{t("Channel")}<select value={draft.channel} onChange={(e) => setDraft((current) => ({ ...current, channel: e.target.value }))}>{strategy.channels.map((channel) => <option key={channel}>{channel}</option>)}</select></label>
      </div>
      <label>{t("Pillar")}<select value={draft.pillar} onChange={(e) => setDraft((current) => ({ ...current, pillar: e.target.value }))}>{strategy.pillars.map((pillar) => <option key={pillar.name}>{pillar.name}</option>)}</select></label>
      {error && <p role="alert" className="error">{error}</p>}
      <div className="actions">
        <button onClick={save} disabled={busy || !draft.topic.trim()}>{t(busy ? "Saving..." : "Save")}</button>
      </div>
    </article>
  );
}

function AddEntry({ businessId, date, strategy, onSaved }: { businessId: string; date: string; strategy: Strategy; onSaved: () => Promise<unknown> }) {
  const [open, setOpen] = useState(false);
  const [topic, setTopic] = useState("");
  const [channel, setChannel] = useState(strategy.channels[0] ?? "");
  const [pillar, setPillar] = useState(strategy.pillars[0]?.name ?? "");
  const { busy, error, run } = useAction();

  const add = async () => {
    if (!topic.trim() || !channel || !pillar) return;
    if (await run(() => planningApi.addEntry(businessId, { date, channel, pillar, topic: topic.trim() }))) {
      setTopic("");
      setOpen(false);
      await onSaved();
    }
  };

  if (!open) return <button className="secondary" onClick={() => setOpen(true)}><Icon name="plus" size={14} /> {t("Add an entry to this day")}</button>;
  return (
    <article className="day-entry">
      <label>{t("Topic")}<input value={topic} maxLength={300} onChange={(e) => setTopic(e.target.value)} aria-label={t("New topic")} /></label>
      <div className="grid-2">
        <label>{t("Channel")}<select value={channel} onChange={(e) => setChannel(e.target.value)}>{strategy.channels.map((item) => <option key={item}>{item}</option>)}</select></label>
        <label>{t("Pillar")}<select value={pillar} onChange={(e) => setPillar(e.target.value)}>{strategy.pillars.map((item) => <option key={item.name}>{item.name}</option>)}</select></label>
      </div>
      {error && <p role="alert" className="error">{error}</p>}
      <div className="actions">
        <button onClick={add} disabled={busy || !topic.trim()}>{t(busy ? "Adding..." : "Add entry")}</button>
        <button className="secondary" onClick={() => setOpen(false)} disabled={busy}>{t("Cancel")}</button>
      </div>
    </article>
  );
}

/** One day of the calendar, opened by clicking it: what is planned, and every field is editable. */
export function DayDrawer({ businessId, date, entries, strategy, onClose, onChanged }: { businessId: string; date: string; entries: CalendarEntry[]; strategy: Strategy; onClose: () => void; onChanged: () => Promise<unknown> }) {
  const label = new Date(`${date}T00:00:00Z`).toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
  return (
    <div className="day-drawer-scrim" onClick={onClose} role="presentation">
      <aside className="day-drawer" role="dialog" aria-label={t("Day plan for {date}", { date: label })} onClick={(event) => event.stopPropagation()}>
        <div className="day-drawer-head">
          <div><span className="eyebrow overline">{t("Day plan")}</span><h3>{label}</h3></div>
          <button className="icon-btn" onClick={onClose} aria-label={t("Close day")}><Icon name="close" size={16} /></button>
        </div>
        <p className="muted small">{entries.length ? t("{count} planned on this day. Change anything here.", { count: entries.length }) : t("Nothing planned for this day yet.")}</p>
        <div className="day-drawer-body">
          {entries.map((entry) => <EntryEditor key={entry.id} entry={entry} strategy={strategy} onSaved={onChanged} />)}
          <AddEntry businessId={businessId} date={date} strategy={strategy} onSaved={onChanged} />
        </div>
      </aside>
    </div>
  );
}
