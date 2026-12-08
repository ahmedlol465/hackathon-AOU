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
  const instagram = integrations?.instagram;
  // One row per channel, in the same shape as the publishing card: mark, name, state, one action.
  const rows = [
    {
      key: "facebook", initial: "F", connected: !!page, note: null,
      name: page ? t("Facebook Page {name}", { name: page.pageName }) : t("Facebook Page"),
      action: page ? t("Reconnect Facebook") : t("Connect Facebook"),
    },
    {
      key: "instagram", initial: "I", connected: !!instagram,
      note: t("Instagram connects through your Facebook page."),
      name: instagram ? t("Instagram {handle}", { handle: `@${instagram.igUsername}` }) : t("Instagram"),
      action: instagram ? t("Reconnect through Facebook") : t("Connect through Facebook"),
    },
    {
      key: "linkedin", initial: "L", connected: false,
      note: t("LinkedIn is not part of publishing yet. Nothing is sent to it."),
      name: t("LinkedIn"), action: null,
    },
  ];
  return (
    <div className="card settings-wide" id="channels">
      <div className="card-head"><div><span className="eyebrow overline">04 / {t("Channels")}</span><h3><Icon name="link" /> {t("Channels")}</h3></div></div>
      <ul className="channel-rows">
        {rows.map((row, index) => (
          <li key={row.key} className="channel-row channel-row-action" style={{ "--i": index } as React.CSSProperties}>
            <span className="channel-icon" aria-hidden="true">{row.initial}</span>
            <div className="channel-main">
              <span className="channel-name">{row.name}</span>
              {row.note && <span className="muted small">{row.note}</span>}
            </div>
            <span className={row.connected ? "badge ok" : "badge warn"}>{row.connected ? t("Connected") : t("Not connected")}</span>
            {row.action
              ? <button className="secondary channel-action" disabled={busy} onClick={connect}>{row.action}</button>
              : <button className="secondary channel-action" disabled>{t("Not available yet")}</button>}
          </li>
        ))}
      </ul>
      <p className="muted small">{t("Approved posts publish to the page you connect, and to its Instagram account when one is linked.")}</p>
      {page && <button className="link" disabled={busy} onClick={disconnect}>{t("Disconnect Facebook page")}</button>}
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
    </div>
  );
}
