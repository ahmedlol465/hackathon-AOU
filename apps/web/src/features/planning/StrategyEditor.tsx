import { useState } from "react";
import { KNOWN_CHANNELS, strategy as strategySchema, type Strategy } from "@aou/shared";

import { useAction } from "../../shared/hooks/useAction";
import { Icon } from "../../shared/ui";
import { t } from "../../shared/i18n";
import { planningApi } from "./planning.api";

const asList = (items: string[]) => items.join(", ");
const parseList = (value: string) => value.split(/[,،\n]+/).map((part) => part.trim()).filter(Boolean).slice(0, 10);

/**
 * The owner rewriting the strategy the AI proposed.
 *
 * The calendar is planned from this text, so it is editable until the strategy is approved.
 */
export function StrategyEditor({ businessId, value, onSaved, onCancel }: { businessId: string; value: Strategy; onSaved: () => Promise<unknown>; onCancel: () => void }) {
  const [draft, setDraft] = useState<Strategy>(value);
  const [validation, setValidation] = useState("");
  const { busy, error, run } = useAction();

  const setPillar = (index: number, patch: Partial<Strategy["pillars"][number]>) =>
    setDraft((current) => ({ ...current, pillars: current.pillars.map((pillar, i) => (i === index ? { ...pillar, ...patch } : pillar)) }));
  const toggleChannel = (channel: string) =>
    setDraft((current) => ({ ...current, channels: current.channels.includes(channel) ? current.channels.filter((c) => c !== channel) : [...current.channels, channel] }));

  const save = async () => {
    const parsed = strategySchema.safeParse({ ...draft, pillars: draft.pillars.filter((pillar) => pillar.name.trim()) });
    if (!parsed.success) { setValidation(t("Positioning, one pillar, one channel and one objective are needed before saving.")); return; }
    setValidation("");
    if (await run(() => planningApi.updateStrategy(businessId, parsed.data))) await onSaved();
  };

  return (
    <div className="card" data-testid="strategy-editor">
      <div className="card-head"><h3><Icon name="pen" /> {t("Edit strategy overview")}</h3></div>
      <p className="muted">{t("Change the positioning, the pillars, the channels or the weekly count. Your calendar is planned from this.")}</p>
      <label>{t("Positioning")}<textarea rows={3} maxLength={600} value={draft.positioning} onChange={(e) => setDraft((current) => ({ ...current, positioning: e.target.value }))} /></label>
      <fieldset className="pillar-editor">
        <legend>{t("Content pillars")}</legend>
        {draft.pillars.map((pillar, index) => (
          <div className="pillar-row" key={index}>
            <label>{t("Name")}<input value={pillar.name} maxLength={80} onChange={(e) => setPillar(index, { name: e.target.value })} /></label>
            <label>{t("Description")}<input value={pillar.description} maxLength={300} onChange={(e) => setPillar(index, { description: e.target.value })} /></label>
            <button type="button" className="link" onClick={() => setDraft((current) => ({ ...current, pillars: current.pillars.filter((_, i) => i !== index) }))} disabled={draft.pillars.length <= 1}>{t("Remove")}</button>
          </div>
        ))}
        <button type="button" className="secondary" onClick={() => setDraft((current) => ({ ...current, pillars: [...current.pillars, { name: "", description: "" }].slice(0, 6) }))} disabled={draft.pillars.length >= 6}><Icon name="plus" size={14} /> {t("Add pillar")}</button>
      </fieldset>
      <fieldset className="channel-editor">
        <legend>{t("Channels")}</legend>
        <div className="chips">
          {KNOWN_CHANNELS.map((channel) => (
            <label key={channel} className="check">
              <input type="checkbox" checked={draft.channels.includes(channel)} onChange={() => toggleChannel(channel)} /> {t(channel)}
            </label>
          ))}
        </div>
      </fieldset>
      <div className="inline">
        <label>{t("Posts per week")}<input type="number" min={1} max={14} value={draft.postsPerWeek} onChange={(e) => setDraft((current) => ({ ...current, postsPerWeek: Number(e.target.value) }))} /></label>
        <label>{t("Objectives (separate with commas)")}<input value={asList(draft.kpis)} onChange={(e) => setDraft((current) => ({ ...current, kpis: parseList(e.target.value) }))} /></label>
      </div>
      {validation && <p role="alert" className="error">{validation}</p>}
      {error && <p role="alert" className="error">{error}</p>}
      <div className="actions">
        <button onClick={save} disabled={busy}>{t(busy ? "Saving..." : "Save strategy")}</button>
        <button className="secondary" onClick={onCancel} disabled={busy}>{t("Cancel")}</button>
      </div>
    </div>
  );
}
