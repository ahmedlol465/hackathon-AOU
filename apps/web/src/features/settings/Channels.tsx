import { useCallback, useEffect, useState } from "react";
import type { AvailablePage, BusinessIntegrations } from "@aou/shared";
import { errorMessage } from "../../shared/api/http";
import { useAction } from "../../shared/hooks/useAction";
import { Icon } from "../../shared/ui";
import { settingsApi } from "./settings.api";
import { setMetaReturnBusiness } from "../../shared/auth/session";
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
  const [pagesLoading, setPagesLoading] = useState(true);
  const [pagesError, setPagesError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const load = useCallback(async () => {
    try { setIntegrations(await settingsApi.integrations(businessId)); } catch (e) { setNotice(errorMessage(e)); }
  }, [businessId]);

  const loadPages = useCallback(async () => {
    setPagesLoading(true);
    setPagesError(null);
    try {
      const result = await settingsApi.pages();
      if (!Array.isArray(result)) throw new Error(t("Could not load your Facebook pages."));
      setPages(result);
    }
    catch (e) { setPagesError(errorMessage(e)); }
    finally { setPagesLoading(false); }
  }, []);

  useEffect(() => { void load(); }, [load]);
  // Always show all pages the user connected, not only on the Meta callback landing.
  useEffect(() => { void loadPages(); }, [loadPages]);

  // Facebook sends the browser back to /settings?meta=... after approval.
  useEffect(() => {
    const outcome = new URLSearchParams(window.location.search).get("meta");
    if (outcome) setNotice(NOTICES[outcome] ?? null);
  }, []);

  const connect = () => void run(async () => {
    const { url } = await settingsApi.startMeta();
    setMetaReturnBusiness(businessId);
    window.location.assign(url);
  });

  const use = (connectionId: string) => void run(async () => {
    await settingsApi.connectPage(businessId, connectionId);
    await Promise.all([load(), loadPages()]);
  });

  const disconnect = () => void run(async () => {
    if (!integrations?.facebook) return;
    const mine = await settingsApi.pages();
    const linked = mine.find((page) => page.businessId === businessId);
    if (linked) await settingsApi.disconnect(linked.connectionId);
    await Promise.all([load(), loadPages()]);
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
      <section className="facebook-pages" aria-labelledby="facebook-pages-title">
        <div className="card-head"><div><h4 id="facebook-pages-title">{t("Your Facebook pages")}</h4><p className="muted small">{t("Choose which page this business will use. Other pages stay connected to your account.")}</p></div></div>
        {pagesError && <p role="alert" className="error">{pagesError}</p>}
        {pagesLoading ? <p className="muted small" role="status">{t("Loading your Facebook pages...")}</p>
          : pagesError ? null
            : pages.length === 0 ? <p className="muted small">{t("No Facebook pages found. Connect Facebook to load your pages.")}</p>
            : <ul className="facebook-page-list">
              {pages.map((candidate) => {
                const selected = candidate.businessId === businessId;
                const usedElsewhere = candidate.businessId !== null && !selected;
                return <li key={candidate.connectionId} className="facebook-page-row">
                  <div className="facebook-page-main">
                    <strong>{candidate.pageName}</strong>
                    {candidate.igUsername && <span className="muted small">@{candidate.igUsername}</span>}
                  </div>
                  <span className={selected ? "badge ok" : usedElsewhere ? "badge warn" : "badge"}>
                    {selected ? t("Used by this business") : usedElsewhere ? t("Used by another business") : t("Available")}
                  </span>
                  {selected
                    ? <button className="secondary" disabled>{t("Selected")}</button>
                    : usedElsewhere
                      ? <button className="secondary" disabled>{t("Unavailable")}</button>
                      : <button className="secondary" disabled={busy} onClick={() => use(candidate.connectionId)}>{t("Attach to this business")}</button>}
                </li>;
              })}
            </ul>}
      </section>
    </div>
  );
}
