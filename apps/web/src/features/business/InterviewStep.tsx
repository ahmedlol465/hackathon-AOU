import { useI18n } from "../../shared/i18n";
import { businessApi } from "./business.api";
import { useEffect, useRef, useState, type FormEvent } from "react";
import type { Business, BrandProfile, ChatTurn } from "@aou/shared";

import { useAction } from "../../shared/hooks/useAction";
import { Icon } from "../../shared/ui";
import { AiText } from "../../shared/ui/AiText";

export function ProfileView({ p }: { p: BrandProfile }) {
  const { tx } = useI18n();
  const list = (items: string[]) => (items.length ? items.join(", ") : "-");
  return (
    <div className="card" data-testid="profile">
      <div className="card-head"><h3><Icon name="user" />{tx("Brand profile")}</h3><span className="badge ok">{tx("Complete")}</span></div>
      <AiText text={p.summary} className="lead" />
      <dl className="facts">
        <div className="fact"><dt>{tx("Audience")}</dt><dd>{p.audience}</dd></div>
        <div className="fact"><dt>{tx("Tone")}</dt><dd><span className="chips">{p.tone.map((t) => <span key={t} className="badge brand">{t}</span>)}</span></dd></div>
        <div className="fact"><dt>{tx("Value propositions")}</dt><dd>{list(p.valueProps)}</dd></div>
        <div className="fact"><dt>{tx("Competitors")}</dt><dd>{list(p.competitors)}</dd></div>
        <div className="fact"><dt>{tx("Goals")}</dt><dd>{list(p.goals)}</dd></div>
        <div className="fact"><dt>{tx("Colours")}</dt><dd>{p.colors.length ? p.colors.map((c) => (<span key={c} className="swatch" style={{ "--c": c } as React.CSSProperties} title={c}><bdi dir="ltr">{c}</bdi></span>)) : "-"}</dd></div>
      </dl>
    </div>
  );
}

export function InterviewStep({ business, hasProfile, onChanged, onContinue, onProgress }: { business: Business; hasProfile: boolean; onChanged: () => Promise<unknown>; onContinue: () => void; onProgress?: (answered: number) => void }) {
  const { tx } = useI18n();
  const [profile, setProfile] = useState<BrandProfile | null>(null);
  const [session, setSession] = useState<string | null>(null);
  const [chat, setChat] = useState<ChatTurn[]>([]);
  const [text, setText] = useState("");
  const { busy, error, run } = useAction();

  useEffect(() => { if (hasProfile) void businessApi.profile(business.id).then(setProfile, () => undefined); }, [hasProfile, business.id]);

  const started = useRef(false);
  const start = async () => {
    const r = await run(() => businessApi.startInterview(business.id));
    if (r) { setSession(r.sessionId); setChat([{ role: "assistant", content: r.question }]); setProfile(null); }
  };
  // No profile yet: begin the interview straight away instead of asking for a click.
  useEffect(() => {
    if (!hasProfile && !started.current) { started.current = true; void start(); }
  }, [hasProfile]);
  const send = async (e: FormEvent) => {
    e.preventDefault();
    if (!session || !text.trim()) return;
    const answer = text.trim();
    setChat((c) => [...c, { role: "user", content: answer }]); setText("");
    const r = await run(() => businessApi.answer(session, answer));
    if (!r) { setChat((messages) => messages.slice(0, -1)); setText(answer); return; }
    if (r.done) { setProfile(r.profile); setSession(null); await onChanged(); }
    else setChat((c) => [...c, { role: "assistant", content: r.question }]);
  };

  const answered = chat.filter((c) => c.role === "user").length;
  useEffect(() => { onProgress?.(answered); }, [answered, onProgress]);

  if (profile && !session) {
    return (<><ProfileView p={profile} /><div className="actions"><button onClick={onContinue}>{tx("Create my experience")}</button><button className="secondary" onClick={start} disabled={busy}>{tx("Redo interview")}</button></div>{error && <p role="alert" className="error">{error}</p>}</>);
  }
  if (!session) {
    return (<div className="card hero"><div className="card-head"><h3><Icon name="chat" />{tx("AI interview")}</h3></div><p className="lead">{tx("Answer a few short questions so the AI can learn your brand. It takes about 5 minutes.")}</p>{error && <p role="alert" className="error">{error}</p>}<button onClick={start} disabled={busy}>{busy ? tx("Starting...") : tx("Start interview")}</button></div>);
  }
  return (
    <div className="card">
      <div className="card-head"><h3><Icon name="chat" />{tx("AI interview")}</h3><span className="badge brand">{tx("{count} answered", { count: answered })}</span></div>
      <div className="progress" aria-hidden="true"><i style={{ width: `${Math.min(100, (answered / 6) * 100)}%` }} /></div>
      <div className="chat">{chat.map((c, i) => (<div key={i} className={c.role}><AiText text={c.content} /></div>))}{busy && <p className="assistant muted"><span className="typing" aria-label={tx("Thinking")}><i /><i /><i /></span></p>}</div>
      <form onSubmit={send} className="inline">
        <input value={text} onChange={(e) => setText(e.target.value)} placeholder={tx("Type your answer")} aria-label={tx("Your answer")} disabled={busy} />
        <button disabled={busy || !text.trim()}>{tx("Send")}</button>
      </form>
      {error && <p role="alert" className="error">{error}</p>}
    </div>
  );
}
