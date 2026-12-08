import { useCallback, useEffect, useState } from "react";
import type { AvailablePage, BusinessIntegrations } from "@aou/shared";
import { errorMessage } from "../../shared/api/http";
import { useAction } from "../../shared/hooks/useAction";
import { Icon } from "../../shared/ui";
import { settingsApi } from "./settings.api";
import { t } from "../../shared/i18n";

const NOTICES: Record<string, string> = {
  connected: "Facebook approved. Pick the page this business posts to.",
  denied: "The Facebook approval was cancelled, so nothing changed.",
  failed: "Facebook did not complete the connection. Try again.",
};

/** Where the owner connects their Facebook page from inside the app. */
export function Channels({ businessId }: { businessId: string }) {
  const { busy, error, run } = useAction();
  const [integrations, setIntegrations] = useState<BusinessIntegrations | null>(null);
  const [pages, setPages] = useState<AvailablePage[]>([]);
  const [notice, setNotice] = useState<string | null>(null);

  const load = useCallback(async () => {
    try { setIntegrations(await settingsApi.integrations(businessId)); } catch (e) { setNotice(errorMessage(e)); }
  }, [businessId]);

  useEffect(() => { void load(); }, [load]);

  // Facebook sends the browser back to /settings?meta=..., which is the signal to show the page list.
  useEffect(() => {
    const outcome = new URLSearchParams(window.location.search).get("meta");
    if (!outcome) return;
    setNotice(NOTICES[outcome] ?? null);
    if (outcome === "connected") void settingsApi.pages().then(setPages).catch(() => setNotice(null));
  }, []);

  const connect = () => void run(async () => {
    const { url } = await settingsApi.startMeta();
    window.location.assign(url);
  });

  const use = (connectionId: string) => void run(async () => {
    await settingsApi.connectPage(businessId, connectionId);
    setPages([]);
    await load();
  });

  const disconnect = () => void run(async () => {
    if (!integrations?.facebook) return;
    const mine = await settingsApi.pages();
    const linked = mine.find((page) => page.businessId === businessId);
    if (linked) await settingsApi.disconnect(linked.connectionId);
    await load();
  });

  const page = integrations?.facebook;
  return (
    <div className="card settings-wide" id="channels">
      <div className="card-head"><div><span className="eyebrow overline">04 / {t("Channels")}</span><h3><Icon name="link" /> {t("Channels")}</h3></div></div>
      <dl className="facts">
        <div className="fact"><dt>{t("Facebook Page")}</dt><dd>{page ? page.pageName : t("Not connected")}</dd></div>
        <div className="fact"><dt>{t("Instagram")}</dt><dd>{integrations?.instagram ? `@${integrations.instagram.igUsername}` : t("Not connected")}</dd></div>
      </dl>
      <p className="muted note">
        {t(page
          ? "Approved posts publish to this page, and to its Instagram account when one is linked."
          : "Connect your Facebook page once. Approved posts then publish to it, and to its Instagram account if you have one.")}
      </p>
      {notice && <p role="status" className="muted">{t(notice)}</p>}
      {error && <p role="alert" className="error">{error}</p>}
      {pages.length > 0 && (
        <ul className="facts">
          {pages.map((candidate) => (
            <li key={candidate.connectionId}>
              <span>{candidate.pageName}{candidate.igUsername ? ` · @${candidate.igUsername}` : ""}</span>
              <button disabled={busy} onClick={() => use(candidate.connectionId)}>{t("Use this page")}</button>
            </li>
          ))}
        </ul>
      )}
      <div className="actions">
        <button disabled={busy} onClick={connect}>{t(busy ? "Opening Facebook..." : page ? "Reconnect Facebook" : "Connect Facebook")}</button>
        {page && <button className="secondary" disabled={busy} onClick={disconnect}>{t("Disconnect")}</button>}
      </div>
    </div>
  );
}
