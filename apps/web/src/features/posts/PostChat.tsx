import { dateLocale, useI18n } from "../../shared/i18n";
import { postsApi } from "./posts.api";
import { useId, useRef, useState, type FormEvent } from "react";
import { audienceEvidence, type AudienceEvidence, type Business } from "@aou/shared";
import { AiText } from "../../shared/ui/AiText";

import { useAction } from "../../shared/hooks/useAction";
import { Icon, Soon } from "../../shared/ui";

type Msg = { role: "assistant" | "user"; text: string };
type Step = "topic" | "when" | "time" | "channel" | "creating";

const fmt = (t: Date) => t.toLocaleString(dateLocale(), { dateStyle: "medium", timeStyle: "short" });

/** Chat that turns a post idea into a creation request: topic, now-or-later, channel. */
export function PostChat({ business, channels, onCreated }: { business: Business; channels: string[]; onCreated: () => Promise<void> }) {
  const { tx } = useI18n();
  const greet = tx("What would you like to post about?");
  const [msgs, setMsgs] = useState<Msg[]>([{ role: "assistant", text: greet }]);
  const [step, setStep] = useState<Step>("topic");
  const [topic, setTopic] = useState("");
  const [text, setText] = useState("");
  const [dt, setDt] = useState("");
  const [linked, setLinked] = useState(false);
  const [evidence, setEvidence] = useState<AudienceEvidence[]>([]);
  const [sourceUrl, setSourceUrl] = useState("");
  const [observedOn, setObservedOn] = useState("");
  const [observation, setObservation] = useState("");
  const [showEvidence, setShowEvidence] = useState(false);
  const [sourceError, setSourceError] = useState("");
  const [timeError, setTimeError] = useState("");
  const evidenceId = useId();
  const submitting = useRef(false);
  const addEvidence = () => {
    const date = new Date(`${observedOn}T00:00:00Z`);
    const parsed = audienceEvidence.safeParse({ id: `source-${Date.now()}-${evidence.length}`, url: sourceUrl.trim(), observedAt: Number.isNaN(date.getTime()) ? "" : date.toISOString(), observation: observation.trim(), origin: "manual" });
    if (!parsed.success || evidence.length >= 20) { setSourceError(tx("Add a valid source URL, observation date, and a note of at least 10 characters.")); return; }
    if (evidence.some((item) => item.url === parsed.data.url)) { setSourceError(tx("This source has already been added.")); return; }
    setEvidence((items) => [...items, parsed.data]);
    setSourceError("");
    setSourceUrl(""); setObservation(""); setObservedOn("");
  };
  const { busy, error, run } = useAction();

  const say = (...m: Msg[]) => setMsgs((c) => [...c, ...m]);
  const askChannel = () => { say({ role: "assistant", text: tx("Which channel should it go to?") }); setStep("channel"); };

  const submitTopic = (e: FormEvent) => {
    e.preventDefault();
    const v = text.trim();
    if (step !== "topic" || v.length < 3) return;
    setTopic(v);
    setText("");
    say({ role: "user", text: v }, { role: "assistant", text: tx("Got it. Post now, or schedule it for later?") });
    setStep("when");
  };

  const pickWhen = (w: "now" | "later") => {
    setTimeError("");
    if (w === "now") setDt("");
    say({ role: "user", text: w === "now" ? tx("Post now") : tx("Schedule for later") });
    if (w === "later") { say({ role: "assistant", text: tx("When should it go out?") }); setStep("time"); }
    else askChannel();
  };

  const setTime = () => {
    const t = new Date(dt);
    if (!dt || Number.isNaN(+t) || +t <= Date.now()) { setTimeError(tx("Choose a future date and time.")); return; }
    setTimeError("");
    say({ role: "user", text: fmt(t) });
    askChannel();
  };

  const linkAccounts = () => {
    if (linked) return;
    setLinked(true);
    say({ role: "assistant", text: tx("Account linking is coming soon: it needs the app's Meta developer credentials. Until then, publish manually from the review step.") });
  };

  const pickChannel = async (c: string) => {
    if (submitting.current) return;
    if (dt && new Date(dt).getTime() <= Date.now()) { setTimeError(tx("Choose a future date and time.")); setStep("time"); return; }
    submitting.current = true;
    say({ role: "user", text: c });
    setStep("creating");
    const publishAt = dt ? new Date(dt).toISOString() : undefined;
    const ok = await run(() => postsApi.requestPost(business.id, topic, { channel: c, publishAt, evidence }));
    submitting.current = false;
    if (!ok) { setStep("topic"); setText(topic); return; }
    say({ role: "assistant", text: tx("Creating your {v0} post{v1}. The agents are on it, progress shows below.", { v0: tx(c), v1: publishAt ? tx(", scheduled for {time}", { time: fmt(new Date(publishAt)) }) : "" }) });
    setStep("topic");
    setTopic("");
    setDt("");
    setEvidence([]);
    await run(onCreated);
  };

  return (
    <div className="card">
      <div className="card-head">
        <h3><Icon name="chat" />{tx("New post")}</h3>
        <span className="grow" />
        <span className="soon-wrap"><button className="secondary small" onClick={linkAccounts}><Icon name="link" size={13} />{tx("Connect Facebook")}</button><Soon /></span>
        <span className="soon-wrap"><button className="secondary small" onClick={linkAccounts}><Icon name="link" size={13} />{tx("Connect Instagram")}</button><Soon /></span>
      </div>
      <div className="chat">
        {msgs.map((m, i) => (<div key={i} className={m.role}><AiText text={m.text} /></div>))}
        {busy && <p className="assistant muted"><span className="typing" aria-label={tx("Working")}><i /><i /><i /></span></p>}
      </div>
      <section className="evidence-section">
        <div className="evidence-heading"><div><h4>{tx("Make your post more informed")}</h4><p className="muted">{tx("Add links and observations to help the AI understand your audience. This is optional.")}</p></div>
          <button type="button" className="secondary" aria-expanded={showEvidence} aria-controls={evidenceId} onClick={() => setShowEvidence((show) => !show)}><Icon name="plus" size={15} />{showEvidence ? tx("Hide source form") : tx("Add sources")}</button>
        </div>
        {evidence.length > 0 && <p className="badge ok">{evidence.length}{tx("sources added")}</p>}
        {showEvidence && <div id={evidenceId} className="evidence-panel">
        <p className="muted">{tx("Add a public source and an observation. When automatic research is configured, the agent also collects up to five excerpts from selected sites. Retrieved excerpts are not independently verified. Without supporting sources, personas remain hypotheses.")}</p>
        <label>{tx("Source URL")}<input aria-label={tx("Evidence source URL")} type="url" dir="ltr" placeholder="https://..." value={sourceUrl} onChange={(e) => setSourceUrl(e.target.value)} disabled={busy} /></label>
        <label>{tx("Observation date")}<input aria-label={tx("Evidence observation date")} type="date" value={observedOn} onChange={(e) => setObservedOn(e.target.value)} disabled={busy} /></label>
        <label>{tx("What did you observe?")}<textarea aria-label={tx("Evidence observation")} maxLength={2000} value={observation} onChange={(e) => setObservation(e.target.value)} disabled={busy} /></label>
        {sourceError && <p role="alert" className="error">{sourceError}</p>}
        <button type="button" className="secondary" onClick={addEvidence} disabled={busy || evidence.length >= 20}>{tx("Save source")}</button>
        <ul>{evidence.map((e) => <li key={e.id}>{e.observation} <button type="button" className="link" disabled={busy} onClick={() => setEvidence((items) => items.filter((x) => x.id !== e.id))}>{tx("Remove source")}</button></li>)}</ul>
        </div>}
      </section>
      {step === "when" && (
        <div className="quick-replies">
          <button className="secondary" onClick={() => pickWhen("now")}>{tx("Post now")}</button>
          <button className="secondary" onClick={() => pickWhen("later")}>{tx("Schedule for later")}</button>
        </div>
      )}
      {step === "time" && (
        <><p className="muted small">{tx("The selected time is a reminder. Publishing still requires a manual action.")}</p><div className="quick-replies">
          <input type="datetime-local" dir="ltr" value={dt} onChange={(e) => setDt(e.target.value)} aria-label={tx("Publish date and time")} min={new Date(Date.now() + 60000 - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 16)} />
          <button className="secondary" onClick={setTime} disabled={!dt}>{tx("Set time")}</button>
        </div></>
      )}
      {timeError && <p role="alert" className="error">{timeError}</p>}
      {step === "channel" && (
        <div className="quick-replies">
          {channels.map((c) => (<button key={c} className="secondary" onClick={() => void pickChannel(c)} disabled={busy}>{tx(c)}</button>))}
        </div>
      )}
      <form onSubmit={submitTopic} className="inline">
        <input value={text} onChange={(e) => setText(e.target.value)} placeholder={tx("Describe your post idea")} aria-label={tx("Post topic")} disabled={busy || step !== "topic"} maxLength={1000} />
        <button disabled={busy || step !== "topic" || text.trim().length < 3}>{tx("Send")}</button>
      </form>
      {error && <p role="alert" className="error">{error}</p>}
    </div>
  );
}
