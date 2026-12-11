import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { audienceEvidence, postRequest, type AudienceEvidence, type Business, type Post } from "@aou/shared";
import { postsApi } from "./posts.api";
import { ApiError } from "../../shared/api/http";
import { useI18n } from "../../shared/i18n";
import { useAction } from "../../shared/hooks/useAction";
import { Icon } from "../../shared/ui";

interface Brief { request: string; channel: string; scheduled: string; evidence: AudienceEvidence[] }
const empty = (channel: string): Brief => ({ request: "", channel, scheduled: "", evidence: [] });
function restore(key: string, channel: string): Brief {
  try { const value = JSON.parse(sessionStorage.getItem(key) ?? "null") as Brief | null; if (value && typeof value.request === "string" && typeof value.channel === "string" && typeof value.scheduled === "string") return { ...value, evidence: Array.isArray(value.evidence) ? value.evidence.flatMap(item => { const parsed = audienceEvidence.safeParse(item); return parsed.success ? [parsed.data] : []; }).slice(0, 20) : [] }; } catch { /* optional draft persistence */ }
  return empty(channel);
}

/** The owner supplies a brief; the saved graph produces and revises the actual caption. */
/** Every half hour of the day: a scheduled post is chosen by date and hour, not by a text field. */
const TIMES = Array.from({ length: 48 }, (_, i) => `${String(Math.floor(i / 2)).padStart(2, "0")}:${i % 2 ? "30" : "00"}`);
export const PUBLISH_GAP_MS = 30 * 60_000;

export function PostChat({ business, channels, scheduledTimes = [], onCreated }: { business: Business; channels: string[]; scheduledTimes?: string[]; onCreated: (post: Post) => Promise<void> }) {
  const { tx } = useI18n();
  const storageKey = `mysm:brief:${business.ownerId ?? "session"}:${business.id}`;
  const [brief, setBrief] = useState(() => restore(storageKey, channels[0] ?? ""));
  const [showEvidence, setShowEvidence] = useState(false);
  const [sourceUrl, setSourceUrl] = useState(""), [observedOn, setObservedOn] = useState(""), [observation, setObservation] = useState("");
  const [validation, setValidation] = useState(""), [sourceError, setSourceError] = useState("");
  const [savingSource, setSavingSource] = useState(false);
  const submitting = useRef(false), evidenceId = useId();
  const { busy, error, run } = useAction();
  useEffect(() => { try { sessionStorage.setItem(storageKey, JSON.stringify(brief)); } catch { /* optional draft persistence */ } }, [storageKey, brief]);
  const change = <K extends keyof Brief>(key: K, value: Brief[K]) => setBrief(current => ({ ...current, [key]: value }));
  const addEvidence = async () => {
    const date = new Date(`${observedOn}T00:00:00Z`);
    const parsed = audienceEvidence.safeParse({ id: `source-${crypto.randomUUID()}`, url: sourceUrl.trim(), observedAt: Number.isNaN(+date) ? "" : date.toISOString(), observation: observation.trim(), origin: "manual" });
    if (!parsed.success || brief.evidence.length >= 20) { setSourceError("Add a valid source URL, observation date, and a note of at least 10 characters."); return; }
    if (brief.evidence.some(source => source.url === parsed.data.url)) { setSourceError("This source has already been added."); return; }
    setSavingSource(true);
    try {
      const saved = await postsApi.saveSource(business.id, parsed.data);
      change("evidence", [...brief.evidence, saved]);
    } catch (e) {
      if (e instanceof ApiError && e.status === 400) { setSourceError("Add a valid source URL, observation date, and a note of at least 10 characters."); return; }
      change("evidence", [...brief.evidence, { ...parsed.data, pageStatus: "unavailable" as const }]);
    } finally { setSavingSource(false); }
    setSourceError(""); setSourceUrl(""); setObservedOn(""); setObservation("");
  };
  const submit = async (event: FormEvent) => {
    event.preventDefault(); if (submitting.current) return;
    const date = brief.scheduled ? new Date(brief.scheduled) : null;
    if (brief.scheduled && (!date || !Number.isFinite(+date) || !brief.scheduled.split("T")[1])) { setValidation(tx("Pick a date and an hour, or leave both empty.")); return; }
    if (date) {
      if (+date - Date.now() < PUBLISH_GAP_MS) { setValidation(tx("Choose a time at least 30 minutes from now.")); return; }
      if (scheduledTimes.some(iso => Math.abs(Date.parse(iso) - +date) < PUBLISH_GAP_MS)) { setValidation(tx("Leave at least 30 minutes between scheduled posts.")); return; }
    }
    const parsed = postRequest.safeParse({ request: brief.request, channel: brief.channel, publishAt: date?.toISOString(), evidence: brief.evidence });
    if (!parsed.success || !channels.includes(brief.channel)) { setValidation("Write a brief of at least 3 characters and choose a platform from your strategy."); return; }
    setValidation(""); submitting.current = true;
    try { await run(async () => { const post = await postsApi.requestPost(business.id, parsed.data.request, { channel: parsed.data.channel, publishAt: parsed.data.publishAt, evidence: parsed.data.evidence }); setBrief(empty(channels[0] ?? "")); try { sessionStorage.removeItem(storageKey); } catch { /* optional */ } await onCreated(post); return post; }); }
    finally { submitting.current = false; }
  };
  return <form className="brief-editor" onSubmit={submit} noValidate>
    <div className="section-heading"><div><span className="eyebrow">01 / {tx("The request")}</span><h2>{tx("What do you want to communicate?")}</h2></div><span className="badge">{tx("Your strategy is the context")}</span></div>
    <p className="muted">{tx("Describe the goal, offer or idea. Your AI team will write the caption and use up to three audience review rounds, depending on the feedback.")}</p>
    <label htmlFor="content-brief">{tx("Content brief")}</label><textarea id="content-brief" aria-label={tx("Content brief")} dir="auto" rows={6} maxLength={1000} value={brief.request} onChange={event => change("request", event.target.value)} placeholder={tx("e.g. Introduce our winter coffee offer to university students in Egypt. Keep it warm and practical.")} disabled={busy} required minLength={3} />
    <div className="brief-meta"><label>{tx("Target platform")}<select aria-label={tx("Target platform")} value={brief.channel} onChange={event => change("channel", event.target.value)} disabled={busy} required>{channels.map(channel => <option key={channel} value={channel}>{tx(channel)}</option>)}</select></label><label>{tx("Preferred publishing time (optional)")}<span className="publish-when"><input type="date" dir="ltr" aria-label={tx("Publish date")} value={brief.scheduled.split("T")[0] ?? ""} onChange={event => change("scheduled", event.target.value ? `${event.target.value}T${brief.scheduled.split("T")[1] ?? "09:00"}` : "")} disabled={busy} min={new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10)} /><select aria-label={tx("Publish hour")} value={brief.scheduled.split("T")[1] ?? ""} onChange={event => change("scheduled", brief.scheduled.split("T")[0] ? `${brief.scheduled.split("T")[0]}T${event.target.value}` : "")} disabled={busy || !brief.scheduled}><option value="">{tx("Hour")}</option>{TIMES.map(time => <option key={time} value={time}>{time}</option>)}</select></span></label></div>
    {brief.scheduled && <p className="inline-notice">{tx("The selected time is a reminder. Publishing still requires a manual action.")}</p>}
    <section className="brief-evidence"><div className="evidence-heading"><div><strong>{tx("Give your brief a source of truth.")}</strong><p className="muted small">{tx("Optional links and observations help distinguish evidence from assumptions.")}</p></div><button type="button" className="secondary" aria-expanded={showEvidence} aria-controls={evidenceId} onClick={() => setShowEvidence(value => !value)}><Icon name="plus" size={14} />{showEvidence ? tx("Hide source form") : tx("Add sources")}</button></div>
      {brief.evidence.length > 0 && <p className="badge ok">{tx("{count} sources added", { count: brief.evidence.length })}</p>}
      {showEvidence && <div id={evidenceId} className="evidence-panel"><div className="grid-2"><label>{tx("Source URL")}<input type="url" dir="ltr" aria-label={tx("Evidence source URL")} value={sourceUrl} onChange={event => setSourceUrl(event.target.value)} placeholder="https://…" disabled={busy} /></label><label>{tx("Observation date")}<input type="date" aria-label={tx("Evidence observation date")} value={observedOn} onChange={event => setObservedOn(event.target.value)} disabled={busy} /></label></div><label>{tx("What did you observe?")}<textarea aria-label={tx("Evidence observation")} value={observation} onChange={event => setObservation(event.target.value)} maxLength={2000} rows={2} disabled={busy} /></label>{sourceError && <p className="error" role="alert">{tx(sourceError)}</p>}<button className="secondary" type="button" onClick={() => void addEvidence()} disabled={busy || savingSource || brief.evidence.length >= 20}>{tx("Save source")}</button><ul>{brief.evidence.map(source => <li key={source.id}><span dir="auto">{source.observation}</span><button type="button" className="link" disabled={busy} onClick={() => change("evidence", brief.evidence.filter(item => item.id !== source.id))}>{tx("Remove source")}</button></li>)}</ul><p className="muted small">{tx("Source excerpts are unverified. They inform hypotheses, not proven audience behavior.")}</p></div>}
    </section>
    {validation && <p role="alert" className="error">{tx(validation)}</p>}{error && <p role="alert" className="error">{error}</p>}
    <div className="brief-submit"><p className="muted small">{tx("Nothing publishes without your review.")}</p><button className="accent" type="submit" disabled={busy || savingSource || !brief.request.trim()}>{busy ? <><span className="spinner" />{tx("Submitting request…")}</> : <>{tx("Generate content")}<Icon name="arrow" size={16} /></>}</button></div>
  </form>;
}
