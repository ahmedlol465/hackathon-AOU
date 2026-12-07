import type { Business } from "@aou/shared";
import { getUser } from "../../shared/auth/session";
import { Icon } from "../../shared/ui";
import { Channels } from "./Channels";
import { t, useLanguage } from "../../shared/i18n";

export function Settings({ business, onRedo, onSignOut }: { business: Business; onRedo: () => void; onSignOut: () => void }) {
  const u = getUser();
  const [language, setLanguage] = useLanguage();
  return (
    <>
      <div className="card">
        <div className="card-head"><h3><Icon name="grid" /> {t("Business")}</h3></div>
        <dl className="facts">
          <div className="fact"><dt>{t("Name")}</dt><dd>{business.name}</dd></div>
          <div className="fact"><dt>{t("Industry")}</dt><dd>{business.industry}</dd></div>
          <div className="fact wide"><dt>{t("Description")}</dt><dd>{business.description || "-"}</dd></div>
        </dl>
        <div className="actions"><button className="secondary" onClick={onRedo}>{t("Redo brand interview")}</button></div>
      </div>
      <Channels businessId={business.id} />
      <div className="card">
        <div className="card-head"><h3><Icon name="globe" /> {t("Language")}</h3></div>
        <p className="muted">{t("This changes the app's buttons and labels. Your posts and strategy stay in the language you wrote them in.")}</p>
        <div className="actions">
          <button className={language === "en" ? "primary" : "secondary"} onClick={() => setLanguage("en")} aria-pressed={language === "en"}>English</button>
          <button className={language === "ar" ? "primary" : "secondary"} onClick={() => setLanguage("ar")} aria-pressed={language === "ar"}>العربية</button>
        </div>
      </div>
      <div className="card">
        <div className="card-head"><h3><Icon name="user" /> {t("Account")}</h3></div>
        <dl className="facts">
          <div className="fact"><dt>{t("Name")}</dt><dd>{u?.name ?? "-"}</dd></div>
          <div className="fact"><dt>{t("Email")}</dt><dd>{u?.email ?? "-"}</dd></div>
        </dl>
        <div className="actions"><button className="secondary" onClick={onSignOut}>{t("Sign out")}</button></div>
      </div>
    </>
  );
}
