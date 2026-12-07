import { useI18n } from "../../shared/i18n";
import type { Business } from "@aou/shared";
import { getUser } from "../../shared/auth/session";
import { Icon } from "../../shared/ui";

export function Settings({ business, onRedo, onSignOut }: { business: Business; onRedo: () => void; onSignOut: () => void }) {
  const { tx } = useI18n();
  const u = getUser();
  return (
    <>
      <div className="card">
        <div className="card-head"><h3><Icon name="grid" />{tx("Business")}</h3></div>
        <dl className="facts">
          <div className="fact"><dt>{tx("Name")}</dt><dd>{business.name}</dd></div>
          <div className="fact"><dt>{tx("Industry")}</dt><dd>{business.industry}</dd></div>
          <div className="fact wide"><dt>{tx("Description")}</dt><dd>{business.description || "-"}</dd></div>
        </dl>
        <div className="actions"><button className="secondary" onClick={onRedo}>{tx("Redo brand interview")}</button></div>
      </div>
      <div className="card">
        <div className="card-head"><h3><Icon name="user" />{tx("Account")}</h3></div>
        <dl className="facts">
          <div className="fact"><dt>{tx("Name")}</dt><dd>{u?.name ?? "-"}</dd></div>
          <div className="fact"><dt>{tx("Email")}</dt><dd>{u?.email ?? "-"}</dd></div>
        </dl>
        <div className="actions"><button className="secondary" onClick={onSignOut}>{tx("Sign out")}</button></div>
      </div>
    </>
  );
}
