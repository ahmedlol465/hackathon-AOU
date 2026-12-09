import type { Business } from "@aou/shared";
import { useI18n } from "../../shared/i18n";
import { LanguageSwitcher } from "../../shared/i18n/LanguageSwitcher";
import { getUser } from "../../shared/auth/session";
import { AutoPublish } from "./AutoPublish";
import { Channels } from "./Channels";
import { CountryEditor } from "./CountryEditor";

export function Settings({ business, refresh, onRedo, onSignOut }: { business: Business; refresh: () => Promise<unknown>; onRedo: () => void; onSignOut: () => void }) {
  const { tx } = useI18n();
  const user = getUser();
  // Both jumps land on the control that fixes the thing the publishing card points at.
  const jump = (id: string) => {
    const target = document.getElementById(id);
    target?.scrollIntoView({ behavior: "smooth", block: "center" });
    target?.querySelector<HTMLElement>("select, button")?.focus({ preventScroll: true });
  };
  return <><div className="page-title"><span className="eyebrow overline">Sanad / {tx("Preferences")}</span><h2>{tx("Settings")}</h2><p className="muted">{tx("Your account, workspace and language preferences.")}</p></div><div className="settings-grid">
    <section className="card"><span className="eyebrow">01 / {tx("Account")}</span><h3>{tx("Your details")}</h3><dl className="facts"><div className="fact"><dt>{tx("Name")}</dt><dd>{user?.name ?? "—"}</dd></div><div className="fact"><dt>{tx("Email")}</dt><dd><bdi>{user?.email ?? "—"}</bdi></dd></div></dl><button className="secondary" onClick={onSignOut}>{tx("Sign out")}</button></section>
    <section className="card"><span className="eyebrow">02 / {tx("Language")}</span><h3>{tx("Designed for your language")}</h3><LanguageSwitcher /><p className="muted small" style={{ marginTop: 16 }}>{tx("Interface language changes labels and layout. It does not translate your saved content.")}</p><dl className="facts"><div className="fact wide"><dt>{tx("Business content language")}</dt><dd>{business.intake?.language === "ar" ? tx("Arabic") : business.intake?.language === "en" ? tx("English") : tx("Automatic, based on business text")}</dd></div></dl></section>
    <section className="card settings-intro"><span className="eyebrow">03 / {tx("Workspace")}</span><h3 dir="auto">{business.name}</h3><dl className="facts"><div className="fact"><dt>{tx("Industry")}</dt><dd dir="auto">{business.industry}</dd></div><div className="fact wide"><dt>{tx("Description")}</dt><dd dir="auto">{business.description?.trim() ? business.description : "—"}</dd></div></dl><CountryEditor business={business} onSaved={refresh} /><div className="row between"><p className="muted small">{tx("Revisit your brand interview to refine the business context.")}</p><button className="secondary" onClick={onRedo}>{tx("Redo brand interview")}</button></div></section>
    <Channels businessId={business.id} />
    <AutoPublish business={business} onSetCountry={() => jump("workspace-country")} onManageConnections={() => jump("channels")} />
  </div></>;
}
