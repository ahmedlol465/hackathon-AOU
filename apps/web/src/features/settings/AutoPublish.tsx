import { useEffect, useState } from "react";
import type { Business, BusinessIntegrations } from "@aou/shared";
import { useAction } from "../../shared/hooks/useAction";
import { t } from "../../shared/i18n";
import { settingsApi } from "./settings.api";

const deviceZone = (): string => {
  try { return Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC"; } catch { return "UTC"; }
};

/**
 * The one place that lets a post go out without review. Off until the owner turns it on,
 * and turning it on is a confirmed, described action rather than a stray click.
 */
export function AutoPublish({ business }: { business: Business }) {
  const [on, setOn] = useState(business.autoPublish);
  const [confirming, setConfirming] = useState(false);
  const [integrations, setIntegrations] = useState<BusinessIntegrations | null>(null);
  const { busy, error, run } = useAction();

  useEffect(() => {
    let off = false;
    void Promise.resolve()
      .then(() => settingsApi.integrations(business.id))
      .then((next) => { if (!off) setIntegrations(next); })
      .catch(() => undefined);
    return () => { off = true; };
  }, [business.id]);

  const confirmOn = () => void run(async () => {
    const saved = await settingsApi.setAutoPublish(business.id, true);
    setOn(saved.autoPublish);
    setConfirming(false);
  });
  const turnOff = () => void run(async () => {
    const saved = await settingsApi.setAutoPublish(business.id, false);
    setOn(saved.autoPublish);
  });

  const channels = [
    integrations?.facebook ? t("Facebook Page {name}", { name: integrations.facebook.pageName }) : null,
    integrations?.instagram ? t("Instagram {handle}", { handle: `@${integrations.instagram.igUsername}` }) : null,
  ].filter((line): line is string => line !== null);

  return (
    <section className="card auto-publish">
      <div className="card-head"><div><span className="eyebrow overline">04 / {t("Publishing")}</span><h3>{t("Automatic publishing")}</h3></div></div>
      <div className="switch-line">
        <button
          type="button" role="switch" aria-checked={on} aria-label={t("Publish without my review")}
          className={`switch${on ? " on" : ""}`} disabled={busy}
          onClick={() => { if (on) turnOff(); else setConfirming(true); }}
        >
          <span className="switch-knob" aria-hidden="true" />
        </button>
        <div>
          <strong>{t("Publish without my review")}</strong>
          <p className="muted small">{on ? t("On: posts the AI plans are published at their scheduled time without waiting for you.") : t("Off: every post waits for your approval before it goes out.")}</p>
        </div>
      </div>
      {confirming && (
        <div className="confirm" role="alertdialog" aria-label={t("Turn on automatic publishing?")}>
          <p><strong>{t("Turn on automatic publishing?")}</strong></p>
          <p className="muted small">{t("Posts the AI plans will go out to your connected channels without your review. You can switch this off again whenever you like; posts already scheduled keep their time.")}</p>
          <div className="actions">
            <button onClick={confirmOn} disabled={busy}>{t(busy ? "Turning on..." : "Turn on automatic publishing")}</button>
            <button className="secondary" onClick={() => setConfirming(false)} disabled={busy}>{t("Keep waiting for my review")}</button>
          </div>
        </div>
      )}
      <dl className="facts">
        <div className="fact wide"><dt>{t("Publishes to")}</dt><dd>{channels.length ? channels.join(" · ") : t("No channel connected yet, so nothing can go out until you connect a page in Channels.")}</dd></div>
        <div className="fact wide"><dt>{t("Publish times")}</dt><dd>{t("Times are set in this device's timezone: {zone}.", { zone: deviceZone() })}</dd></div>
      </dl>
      {!business.country && <p className="muted small">{t("Your workspace country is not set. Set it in Workspace so the plan and its language match your market.")}</p>}
      {error && <p role="alert" className="error">{error}</p>}
    </section>
  );
}
