import { useId, useRef, useState, type FormEvent } from "react";
import { brandProfileEdit, type BrandProfile, type BrandProfileEdit } from "@aou/shared";
import { useI18n } from "../../shared/i18n";
import { useAction } from "../../shared/hooks/useAction";
import { businessApi } from "./business.api";

const fields = [
  { key: "summary", label: "Brand summary", required: true, list: false },
  { key: "audience", label: "Audience", required: true, list: false },
  { key: "tone", label: "Tone", required: true, list: true },
  { key: "valueProps", label: "Value propositions", required: true, list: true },
  { key: "competitors", label: "Competitors", required: false, list: true },
  { key: "goals", label: "Goals", required: true, list: true },
  { key: "colors", label: "Colours", required: false, list: true },
] as const;
type Field = keyof BrandProfileEdit;

export function ProfileEditor({ businessId, profile, onCancel, onSaved }: {
  businessId: string; profile: BrandProfile; onCancel: () => void; onSaved: (profile: BrandProfile) => Promise<void>;
}) {
  const { tx } = useI18n(), id = useId();
  const [values, setValues] = useState(() => Object.fromEntries(fields.map(({ key }) => [key, Array.isArray(profile[key]) ? profile[key].join("\n") : profile[key]])) as Record<Field, string>);
  const [invalid, setInvalid] = useState<Field[]>([]);
  const controls = useRef<Partial<Record<Field, HTMLTextAreaElement>>>({});
  const { busy, error, run } = useAction();
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const parsed = brandProfileEdit.safeParse(Object.fromEntries(fields.map(field => [field.key, field.list ? values[field.key].split(/\r?\n/).map(value => value.trim()).filter(Boolean) : values[field.key]])));
    if (!parsed.success) {
      const keys = [...new Set(parsed.error.issues.map(issue => issue.path[0] as Field))];
      setInvalid(keys); controls.current[keys[0]!]?.focus(); return;
    }
    setInvalid([]);
    const saved = await run(() => businessApi.editProfile(businessId, parsed.data));
    if (saved) await onSaved(saved);
  };
  return <form className="card profile-editor" onSubmit={submit} aria-label={tx("Edit business profile")}>
    <h2>{tx("Edit your business details")}</h2>
    <p className="muted">{tx("Correct anything the interview missed. Your saved details will be used to create your workspace.")}</p>
    <div className="profile-editor-fields">{fields.map(field => <div key={field.key} className={field.key === "summary" ? "wide" : ""}>
      <label htmlFor={`${id}-${field.key}`}>{tx(field.label)}{!field.required && <span className="muted"> · {tx("optional")}</span>}</label>
      {field.list && <p id={`${id}-${field.key}-hint`} className="muted small">{tx("One item per line")}</p>}
      <textarea id={`${id}-${field.key}`} ref={element => { if (element) controls.current[field.key] = element; }} value={values[field.key]} onChange={event => setValues(previous => ({ ...previous, [field.key]: event.target.value }))} rows={field.key === "summary" ? 5 : 3} required={field.required} disabled={busy} aria-invalid={invalid.includes(field.key)} aria-describedby={invalid.includes(field.key) ? `${id}-${field.key}-error` : field.list ? `${id}-${field.key}-hint` : undefined} autoFocus={field.key === "summary"} />
      {invalid.includes(field.key) && <p id={`${id}-${field.key}-error`} className="error small">{tx("Check this field for missing or overly long values.")}</p>}
    </div>)}</div>
    {error && <p role="alert" className="error">{error}</p>}
    <div className="actions"><button disabled={busy}>{busy ? tx("Saving changes...") : tx("Save changes")}</button><button type="button" className="secondary" disabled={busy} onClick={onCancel}>{tx("Cancel")}</button></div>
  </form>;
}
