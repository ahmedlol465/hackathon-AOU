import { useI18n } from "../i18n";

export function Brand({ compact = false }: { compact?: boolean }) {
  const { tx } = useI18n();
  return <div className="brand-identity"><span className="wordmark" dir="ltr">Sanad<span>.</span></span>{!compact && <small>{tx("Creative Intelligence Studio")}</small>}</div>;
}

/** Original typographic composition: product steps, not fabricated analytics. */
export function BrandComposition() {
  const { tx } = useI18n();
  return <div className="brand-composition" aria-hidden="true"><div className="composition-orbit" /><div className="composition-sheet"><span className="eyebrow">Sanad / 01</span><span className="composition-title">{tx("An idea, understood.")}</span><div className="composition-rule" /><div className="composition-line" /><div className="composition-line short" /><span className="composition-stamp">{tx("Context before content")}</span></div><span className="composition-label">{tx("Your brief")}</span><span className="composition-label second">{tx("Human judgment")}</span></div>;
}
