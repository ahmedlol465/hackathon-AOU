import { useEffect, useState, type FormEvent } from "react";
import type { Business, BrandProfile, ChatTurn } from "@aou/shared";
import { api } from "../api";
import { useAction } from "../hooks";

export function ProfileView({ p }: { p: BrandProfile }) {
  const list = (items: string[]) => (items.length ? items.join(", ") : "-");
  return (
    <div className="card" data-testid="profile">
      <h3>Brand profile</h3>
      <p>{p.summary}</p>
      <dl>
        <dt>Audience</dt><dd>{p.audience}</dd>
        <dt>Tone</dt><dd>{list(p.tone)}</dd>
        <dt>Value propositions</dt><dd>{list(p.valueProps)}</dd>
        <dt>Competitors</dt><dd>{list(p.competitors)}</dd>
        <dt>Goals</dt><dd>{list(p.goals)}</dd>
        <dt>Colours</dt><dd>{p.colors.length ? p.colors.map((c) => (<span key={c} className="swatch" style={{ background: c }} title={c}>{c}</span>)) : "-"}</dd>
      </dl>
    </div>
  );
}

export function InterviewStep({ business, hasProfile, onChanged, onContinue }: { business: Business; hasProfile: boolean; onChanged: () => Promise<unknown>; onContinue: () => void }) {
  const [profile, setProfile] = useState<BrandProfile | null>(null);
  const [session, setSession] = useState<string | null>(null);
  const [chat, setChat] = useState<ChatTurn[]>([]);
  const [text, setText] = useState("");
  const { busy, error, run } = useAction();

  useEffect(() => { if (hasProfile) void api.profile(business.id).then(setProfile, () => undefined); }, [hasProfile, business.id]);

  const start = async () => {
    const r = await run(() => api.startInterview(business.id));
    if (r) { setSession(r.sessionId); setChat([{ role: "assistant", content: r.question }]); setProfile(null); }
  };
  const send = async (e: FormEvent) => {
    e.preventDefault();
    if (!session || !text.trim()) return;
    const answer = text.trim();
    setChat((c) => [...c, { role: "user", content: answer }]); setText("");
    const r = await run(() => api.answer(session, answer));
    if (!r) return;
    if (r.done) { setProfile(r.profile); setSession(null); await onChanged(); }
    else setChat((c) => [...c, { role: "assistant", content: r.question }]);
  };

  if (profile && !session) {
    return (<><ProfileView p={profile} /><div className="actions"><button onClick={onContinue}>Continue to strategy</button><button className="secondary" onClick={start} disabled={busy}>Redo interview</button></div>{error && <p role="alert" className="error">{error}</p>}</>);
  }
  if (!session) {
    return (<div className="card"><h3>AI interview</h3><p>Answer a few short questions so the AI can learn your brand. It takes about 5 minutes.</p>{error && <p role="alert" className="error">{error}</p>}<button onClick={start} disabled={busy}>{busy ? "Starting..." : "Start interview"}</button></div>);
  }
  const answered = chat.filter((c) => c.role === "user").length;
  return (
    <div className="card">
      <h3>AI interview <span className="muted">answers: {answered}</span></h3>
      <div className="chat">{chat.map((c, i) => (<p key={i} className={c.role}>{c.content}</p>))}{busy && <p className="assistant muted">Thinking...</p>}</div>
      <form onSubmit={send} className="inline">
        <input value={text} onChange={(e) => setText(e.target.value)} placeholder="Type your answer" aria-label="Your answer" disabled={busy} />
        <button disabled={busy || !text.trim()}>Send</button>
      </form>
      {error && <p role="alert" className="error">{error}</p>}
    </div>
  );
}
