import { useRef, type KeyboardEvent } from "react";
import { useI18n } from "../i18n";

export function Tabs<T extends string>({ id, label, items, value, onChange }: {
  id: string; label: string; items: readonly { value: T; label: string; disabled?: boolean }[]; value: T; onChange: (value: T) => void;
}) {
  const { locale } = useI18n();

  const buttons = useRef<(HTMLButtonElement | null)[]>([]);
  const move = (event: KeyboardEvent, index: number) => {
    const enabled = items.map((item, i) => item.disabled ? -1 : i).filter(i => i >= 0);
    const position = enabled.indexOf(index), step = locale === "ar" ? -1 : 1;
    const next = event.key === "Home" ? enabled[0] : event.key === "End" ? enabled.at(-1) : event.key === "ArrowRight" ? enabled[(position + step + enabled.length) % enabled.length] : event.key === "ArrowLeft" ? enabled[(position - step + enabled.length) % enabled.length] : undefined;
    if (next === undefined) return;
    event.preventDefault(); onChange(items[next]!.value); buttons.current[next]?.focus();
  };
  return <div className="studio-tabs" role="tablist" aria-label={label}>{items.map((item, index) => <button key={item.value} id={`${id}-tab-${item.value}`} aria-controls={`${id}-panel`} ref={element => { buttons.current[index] = element; }} role="tab" type="button" aria-selected={value === item.value} tabIndex={value === item.value ? 0 : -1} disabled={item.disabled} onClick={() => onChange(item.value)} onKeyDown={event => move(event, index)}>{item.label}</button>)}</div>;
}
