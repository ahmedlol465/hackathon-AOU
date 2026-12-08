import { MIN_PUBLISH_LEAD_MS } from "@aou/shared";
import { useI18n } from "../../shared/i18n";

/** Local wall-clock minutes for the controls; requests send the corresponding ISO instant. */
export function localScheduleValue(date: Date) {
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export function PublishSchedule({ value, onChange, disabled }: { value: string; onChange: (value: string) => void; disabled: boolean }) {
  const { tx } = useI18n();
  const [date = "", time = ""] = value.split("T");
  const earliest = new Date(Math.ceil((Date.now() + MIN_PUBLISH_LEAD_MS) / 60000) * 60000);
  const update = (nextDate: string, nextTime: string) => onChange(nextDate || nextTime ? `${nextDate}T${nextTime}` : "");
  return <fieldset className="publish-schedule">
    <legend>{tx("Preferred publishing time (optional)")}</legend>
    <div className="publish-schedule-fields">
      <label>{tx("Publishing date")}<input type="date" dir="ltr" aria-label={tx("Publishing date")} value={date} min={localScheduleValue(earliest).slice(0, 10)} onChange={event => update(event.target.value, time)} disabled={disabled} /></label>
      <label>{tx("Publishing time")}<input type="time" dir="ltr" step="60" aria-label={tx("Publishing time")} value={time} onChange={event => update(date, event.target.value)} disabled={disabled} /></label>
    </div>
    <p className="muted small">{tx("Choose a time at least 30 minutes from now. Times use your device timezone: {zone}.", { zone: Intl.DateTimeFormat().resolvedOptions().timeZone })}</p>
  </fieldset>;
}
