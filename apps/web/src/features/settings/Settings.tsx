import type { Business } from "@aou/shared";
import { getUser } from "../../shared/auth/session";
import { Icon } from "../../shared/ui";
import { Channels } from "./Channels";

export function Settings({ business, onRedo, onSignOut }: { business: Business; onRedo: () => void; onSignOut: () => void }) {
  const u = getUser();
  return (
    <>
      <div className="card">
        <div className="card-head"><h3><Icon name="grid" /> Business</h3></div>
        <dl className="facts">
          <div className="fact"><dt>Name</dt><dd>{business.name}</dd></div>
          <div className="fact"><dt>Industry</dt><dd>{business.industry}</dd></div>
          <div className="fact wide"><dt>Description</dt><dd>{business.description || "-"}</dd></div>
        </dl>
        <div className="actions"><button className="secondary" onClick={onRedo}>Redo brand interview</button></div>
      </div>
      <Channels businessId={business.id} />
      <div className="card">
        <div className="card-head"><h3><Icon name="user" /> Account</h3></div>
        <dl className="facts">
          <div className="fact"><dt>Name</dt><dd>{u?.name ?? "-"}</dd></div>
          <div className="fact"><dt>Email</dt><dd>{u?.email ?? "-"}</dd></div>
        </dl>
        <div className="actions"><button className="secondary" onClick={onSignOut}>Sign out</button></div>
      </div>
    </>
  );
}
