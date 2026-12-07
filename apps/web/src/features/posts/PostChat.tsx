import { postsApi } from "./posts.api";
import { useState, type FormEvent } from "react";
import type { AudienceEvidence, Business } from "@aou/shared";

import { useAction } from "../../shared/hooks/useAction";
import { Icon, Soon } from "../../shared/ui";

type Msg = { role: "assistant" | "user"; text: string };
type Step = "topic" | "when" | "time" | "channel" | "creating";

const fmt = (t: Date) => t.toLocaleString("en", { dateStyle: "medium", timeStyle: "short" });

/** Chat that turns a post idea into a creation request: topic, now-or-later, channel. */
export function PostChat({ business, channels, onCreated }: { business: Business; channels: string[]; onCreated: () => Promise<void> }) {
  const greet = "What would you like to post about?";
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
  const addEvidence = () => {
    if (!/^https?:\/\//.test(sourceUrl) || !observedOn || observation.trim().length < 10 || evidence.length >= 20) return;
    try { new URL(sourceUrl); } catch { return; }
    setEvidence((items) => [...items, { id: `source-${Date.now()}-${items.length}`, url: sourceUrl, observedAt: new Date(`${observedOn}T00:00:00Z`).toISOString(), observation: observation.trim() }]);
    setSourceUrl(""); setObservation(""); setObservedOn("");
  };
  const { busy, error, run } = useAction();

  const say = (...m: Msg[]) => setMsgs((c) => [...c, ...m]);
  const askChannel = () => { say({ role: "assistant", text: "Which channel should it go to?" }); setStep("channel"); };

  const submitTopic = (e: FormEvent) => {
    e.preventDefault();
    const v = text.trim();
    if (step !== "topic" || v.length < 3) return;
    setTopic(v);
    setText("");
    say({ role: "user", text: v }, { role: "assistant", text: "Got it. Post now, or schedule it for later?" });
    setStep("when");
  };

  const pickWhen = (w: "now" | "later") => {
    say({ role: "user", text: w === "now" ? "Post now" : "Schedule for later" });
    if (w === "later") { say({ role: "assistant", text: "When should it go out?" }); setStep("time"); }
    else askChannel();
  };

  const setTime = () => {
    const t = new Date(dt);
    if (!dt || Number.isNaN(+t)) return;
    say({ role: "user", text: fmt(t) });
    askChannel();
  };

  const linkAccounts = () => {
    if (linked) return;
    setLinked(true);
    say({ role: "assistant", text: "Account linking is coming soon: it needs the app's Meta developer credentials. Until then, publish manually from the review step." });
  };

  const pickChannel = async (c: string) => {
    say({ role: "user", text: c });
    setStep("creating");
    const publishAt = dt ? new Date(dt).toISOString() : undefined;
    const ok = await run(() => postsApi.requestPost(business.id, topic, { channel: c, publishAt, evidence }));
    if (!ok) { setStep("topic"); return; }
    say({ role: "assistant", text: `Creating your ${c} post${publishAt ? `, scheduled for ${fmt(new Date(publishAt))}` : ""}. The agents are on it, progress shows below.` });
    await onCreated();
    setStep("topic");
    setTopic("");
    setDt("");
    setEvidence([]);
  };

  return (
    <div className="card">
      <div className="card-head">
        <h3><Icon name="chat" /> New post</h3>
        <span className="grow" />
        <span className="soon-wrap"><button className="secondary small" onClick={linkAccounts}><Icon name="link" size={13} /> Connect Facebook</button><Soon /></span>
        <span className="soon-wrap"><button className="secondary small" onClick={linkAccounts}><Icon name="link" size={13} /> Connect Instagram</button><Soon /></span>
      </div>
      <div className="chat">
        {msgs.map((m, i) => (<p key={i} className={m.role}>{m.text}</p>))}
        {busy && <p className="assistant muted"><span className="typing" aria-label="Working"><i /><i /><i /></span></p>}
      </div>
      <details>
        <summary>Audience evidence (optional, {evidence.length} sources)</summary>
        <p className="muted">Add a public source and an observation. When automatic research is configured, the agent also collects up to five excerpts from selected sites. Retrieved excerpts are not independently verified. Without supporting sources, personas remain hypotheses.</p>
        <label>Source URL<input aria-label="Evidence source URL" type="url" value={sourceUrl} onChange={(e) => setSourceUrl(e.target.value)} disabled={busy} /></label>
        <label>Observation date<input aria-label="Evidence observation date" type="date" value={observedOn} onChange={(e) => setObservedOn(e.target.value)} disabled={busy} /></label>
        <label>What did you observe?<textarea aria-label="Evidence observation" maxLength={2000} value={observation} onChange={(e) => setObservation(e.target.value)} disabled={busy} /></label>
        <button type="button" className="secondary" onClick={addEvidence} disabled={busy || !/^https?:\/\//.test(sourceUrl) || !observedOn || observation.trim().length < 10 || evidence.length >= 20}>Add source</button>
        <ul>{evidence.map((e) => <li key={e.id}>{e.observation} <button type="button" className="link" disabled={busy} onClick={() => setEvidence((items) => items.filter((x) => x.id !== e.id))}>Remove source</button></li>)}</ul>
      </details>
      {step === "when" && (
        <div className="quick-replies">
          <button className="secondary" onClick={() => pickWhen("now")}>Post now</button>
          <button className="secondary" onClick={() => pickWhen("later")}>Schedule for later</button>
        </div>
      )}
      {step === "time" && (
        <div className="quick-replies">
          <input type="datetime-local" value={dt} onChange={(e) => setDt(e.target.value)} aria-label="Publish date and time" min={new Date(Date.now() + 60000).toISOString().slice(0, 16)} />
          <button className="secondary" onClick={setTime} disabled={!dt}>Set time</button>
        </div>
      )}
      {step === "channel" && (
        <div className="quick-replies">
          {channels.map((c) => (<button key={c} className="secondary" onClick={() => void pickChannel(c)} disabled={busy}>{c}</button>))}
        </div>
      )}
      <form onSubmit={submitTopic} className="inline">
        <input value={text} onChange={(e) => setText(e.target.value)} placeholder="Describe your post idea" aria-label="Post topic" disabled={busy || step !== "topic"} maxLength={1000} />
        <button disabled={busy || step !== "topic" || text.trim().length < 3}>Send</button>
      </form>
      {error && <p role="alert" className="error">{error}</p>}
    </div>
  );
}
