import { useEffect, useRef, useState } from "react";
import type { Business, BusinessIntegrations, Post } from "@aou/shared";
import { useAction } from "../../shared/hooks/useAction";
import { Icon } from "../../shared/ui";
import { t } from "../../shared/i18n";
import { postsApi } from "../posts/posts.api";
import { settingsApi } from "./settings.api";

const deviceZone = (): string => {
  try { return Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC"; } catch { return "UTC"; }
};
const when = (iso: string) => new Date(iso).toLocaleString(undefined, { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
const shorten = (text: string, max = 44) => (text.length > max ? `${text.slice(0, max - 1)}…` : text);

/**
 * The one place that lets a post go out without review. Off until the owner turns it on,
 * and turning it on is a described, confirmed action rather than a stray click.
 */
export function AutoPublish({ business, onSetCountry, onManageConnections }: { business: Business; onSetCountry: () => void; onManageConnections: () => void }) {
  const [on, setOn] = useState(business.autoPublish);
  const [confirming, setConfirming] = useState(false);
  const [integrations, setIntegrations] = useState<BusinessIntegrations | null>(null);
  const [scheduled, setScheduled] = useState<Post[]>([]);
  const [toast, setToast] = useState(false);
  const { busy, error, run } = useAction();
  const switchRef = useRef<HTMLButtonElement>(null);
  const confirmRef = useRef<HTMLButtonElement>(null);
  const wasConfirming = useRef(false);

  useEffect(() => {
    let off = false;
    void Promise.resolve()
      .then(() => settingsApi.integrations(business.id))
      .then((next) => { if (!off) setIntegrations(next); })
      .catch(() => undefined);
    void Promise.resolve()
      .then(() => postsApi.posts(business.id))
      .then((next) => { if (!off) setScheduled(next.filter((post) => post.publishAt && Date.parse(post.publishAt) > Date.now())); })
      .catch(() => undefined);
    return () => { off = true; };
  }, [business.id]);

  // Focus moves into the confirmation while it is up, and back to the switch when it closes.
  useEffect(() => {
    if (confirming) confirmRef.current?.focus();
    else if (wasConfirming.current) switchRef.current?.focus({ preventScroll: true });
    wasConfirming.current = confirming;
  }, [confirming]);

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(false), 5000);
    return () => clearTimeout(timer);
  }, [toast]);

  const confirmOn = () => void run(async () => {
    const saved = await settingsApi.setAutoPublish(business.id, true);
    setOn(saved.autoPublish);
    setConfirming(false);
    setToast(true);
  });
  const turnOff = () => void run(async () => {
    const saved = await settingsApi.setAutoPublish(business.id, false);
    setOn(saved.autoPublish);
    setToast(false);
  });

  const channels = [
    { key: "facebook", initial: "F", name: integrations?.facebook ? t("Facebook Page {name}", { name: integrations.facebook.pageName }) : t("Facebook Page"), connected: !!integrations?.facebook },
    { key: "instagram", initial: "I", name: integrations?.instagram ? t("Instagram {handle}", { handle: `@${integrations.instagram.igUsername}` }) : t("Instagram"), connected: !!integrations?.instagram },
  ];
  const upcoming = [...scheduled].sort((a, b) => Date.parse(a.publishAt!) - Date.parse(b.publishAt!)).slice(0, 3);

  return (
    <section className="card auto-publish">
      <div className="card-head"><div><span className="eyebrow overline">05 / {t("Publishing")}</span><h3>{t("Automatic publishing")}</h3></div></div>
      {toast && (
        <div className="toast" role="status" aria-live="polite">
          <Icon name="check" size={14} />
          <span>{t("Automatic publishing is on. Posts will go out without your review.")}</span>
          <button className="link" onClick={() => setToast(false)} aria-label={t("Dismiss")}>{t("Dismiss")}</button>
        </div>
      )}
      <div className="switch-line">
        <button
          ref={switchRef} type="button" role="switch" aria-checked={on} aria-label={t("Publish without my review")}
          aria-describedby="auto-publish-state"
          className={`switch${on ? " on" : ""}${confirming ? " pending" : ""}`} disabled={busy}
          onClick={() => { if (on) turnOff(); else if (!confirming) setConfirming(true); }}
        >
          <span className="switch-knob" aria-hidden="true" />
        </button>
        <div>
          <strong>{t("Publish without my review")}</strong>
          <p className="muted small state-line" id="auto-publish-state" aria-live="polite">
            <span className={`state${on ? "" : " shown"}`} aria-hidden={on}>{t("Off: every post waits for your approval before it goes out.")}</span>
            <span className={`state${on ? " shown" : ""}`} aria-hidden={!on}>{t("On: posts the AI plans are published at their scheduled time without waiting for you.")}</span>
          </p>
        </div>
      </div>
      {confirming && (
        <div className="confirm-wrap">
          <div
            className="confirm" role="alertdialog" aria-labelledby="auto-publish-confirm-title"
            onKeyDown={(event) => { if (event.key === "Escape" && !busy) setConfirming(false); }}
          >
            <p id="auto-publish-confirm-title"><strong>{t("Turn on automatic publishing?")}</strong></p>
            <p className="muted small">{t("Posts the AI plans will go out to your connected channels without your review. You can switch this off again whenever you like; posts already scheduled keep their time.")}</p>
            <div className="actions">
              <button ref={confirmRef} onClick={confirmOn} disabled={busy}>{t(busy ? "Turning on..." : "Turn on automatic publishing")}</button>
              <button className="secondary" onClick={() => setConfirming(false)} disabled={busy}>{t("Keep waiting for my review")}</button>
            </div>
          </div>
        </div>
      )}
      <section className="auto-block">
        <h4>{t("Publishes to")}</h4>
        <ul className="channel-rows">
          {channels.map((channel, index) => (
            <li key={channel.key} className="channel-row" style={{ "--i": index } as React.CSSProperties}>
              <span className="channel-icon" aria-hidden="true">{channel.initial}</span>
              <span className="channel-name">{channel.name}</span>
              <span className={channel.connected ? "badge ok" : "badge warn"}>{channel.connected ? t("Connected") : t("Not connected")}</span>
            </li>
          ))}
        </ul>
        <button className="link auto-link" onClick={onManageConnections}>{t("Manage connections")}<Icon name="arrow" size={13} /></button>
      </section>
      <section className="auto-block">
        <h4>{t("Publish times")}</h4>
        {upcoming.length ? (
          <ul className="time-rows">
            {upcoming.map((post) => (
              <li key={post.id}>
                <span className="time">{when(post.publishAt!)}</span>
                <span className="muted small">{post.channel ? t(post.channel) : t("Default channel")} · {shorten(post.request)}</span>
              </li>
            ))}
          </ul>
        ) : <p className="muted small">{t("No post is scheduled yet.")}</p>}
        <p className="muted small">{t("Times are set in this device's timezone: {zone}.", { zone: deviceZone() })}</p>
      </section>
      {!business.country && (
        <p className="muted small country-note">{t("Your workspace country is not set.")} <button className="link" onClick={onSetCountry}>{t("Set country")}</button></p>
      )}
      {error && <p role="alert" className="error">{error}</p>}
    </section>
  );
}
