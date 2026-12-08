import type { Business } from "@aou/shared";
import { useState } from "react";
import { useI18n } from "../../shared/i18n";
import { useAction } from "../../shared/hooks/useAction";
import { settingsApi } from "./settings.api";
import { LanguageSwitcher } from "../../shared/i18n/LanguageSwitcher";
import { getUser } from "../../shared/auth/session";

export function Settings({ business, onRedo, onSignOut }: { business: Business; onRedo: () => void; onSignOut: () => void }) {
  const { locale, tx } = useI18n();
  const user = getUser();
  const [autoPublish, setAutoPublish] = useState(business.autoPublish);
  const publishing = useAction();
  const togglePublishing = () => void publishing.run(async () => {
    const saved = await settingsApi.setAutoPublish(business.id, !autoPublish);
    setAutoPublish(saved.autoPublish);
  });
  const country = business.country ? new Intl.DisplayNames([locale], { type: "region" }).of(business.country) : tx("Not specified");
  return <><div className="page-title"><span className="eyebrow overline">mysm / {tx("Preferences")}</span><h2>{tx("Settings")}</h2><p className="muted">{tx("Your account, workspace and language preferences.")}</p></div><div className="settings-grid">
    <section className="card"><span className="eyebrow">01 / {tx("Account")}</span><h3>{tx("Your details")}</h3><dl className="facts"><div className="fact"><dt>{tx("Name")}</dt><dd>{user?.name ?? "—"}</dd></div><div className="fact"><dt>{tx("Email")}</dt><dd><bdi>{user?.email ?? "—"}</bdi></dd></div></dl><button className="secondary" onClick={onSignOut}>{tx("Sign out")}</button></section>
    <section className="card"><span className="eyebrow">02 / {tx("Language")}</span><h3>{tx("Designed for your language")}</h3><LanguageSwitcher /><p className="muted small" style={{ marginTop: 16 }}>{tx("Interface language changes labels and layout. It does not translate your saved content.")}</p><dl className="facts"><div className="fact wide"><dt>{tx("Business content language")}</dt><dd>{business.intake?.language === "ar" ? tx("Arabic") : business.intake?.language === "en" ? tx("English") : tx("Automatic, based on business text")}</dd></div></dl></section>
    <section className="card settings-intro"><span className="eyebrow">03 / {tx("Workspace")}</span><h3 dir="auto">{business.name}</h3><dl className="facts"><div className="fact"><dt>{tx("Industry")}</dt><dd dir="auto">{business.industry}</dd></div><div className="fact"><dt>{tx("Country")}</dt><dd>{country}</dd></div><div className="fact wide"><dt>{tx("Description")}</dt><dd dir="auto">{business.description?.trim() ? business.description : "—"}</dd></div></dl><div className="row between"><p className="muted small">{tx("Revisit your brand interview to refine the business context.")}</p><button className="secondary" onClick={onRedo}>{tx("Redo brand interview")}</button></div></section>
    <section className="card"><span className="eyebrow">05 / {tx("Publishing")}</span><h3>{tx("Let the AI publish on its own")}</h3>
      <p className="muted small">{tx("Off by default. The AI plans the post and writes it, then leaves it in review for you. When this is on, a post the AI plans is published at its scheduled time without waiting for your approval.")}</p>
      <label className="switch-row">
        <input type="checkbox" role="switch" checked={autoPublish} disabled={publishing.busy} onChange={togglePublishing} />
        <span>{autoPublish ? tx("The AI publishes the posts it plans") : tx("Every post waits for your approval")}</span>
      </label>
      {publishing.error && <p role="alert" className="error">{publishing.error}</p>}
    </section>
  </div></>;
}
