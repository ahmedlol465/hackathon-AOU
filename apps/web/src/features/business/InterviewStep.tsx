import { useI18n } from "../../shared/i18n";
import { businessApi } from "./business.api";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { INTERVIEW_MAX_ANSWERS, type Business, type BrandProfile, type ChatTurn, type InterviewMode } from "@aou/shared";
import { InterviewCompleted, InterviewProcessing } from "./InterviewFeedback";
import { ProfileEditor } from "./ProfileEditor";

import { useAction } from "../../shared/hooks/useAction";
import { Icon } from "../../shared/ui";
import { AiText } from "../../shared/ui/AiText";

export function ProfileView({ p }: { p: BrandProfile }) {
  const { tx } = useI18n();
  const list = (items: string[]) => (items.length ? items.join(", ") : "-");
  return (
    <div className="card" data-testid="profile">
      <div className="card-head"><h3><Icon name="user" />{tx("Brand profile")}</h3><span className="badge ok">{p.editedByOwner ? tx("Edited by you") : tx("Complete")}</span></div>
      <AiText text={p.summary} className="lead" />
      {p.source === "guided" && <p className="interview-mode-note">{tx("This profile records your answers without AI analysis. Unspecified details are marked as not supplied.")}</p>}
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

export function InterviewStep({ business, hasProfile, onChanged, onContinue, onProgress, canEdit = true }: { business: Business; hasProfile: boolean; canEdit?: boolean; onChanged: () => Promise<unknown>; onContinue: () => void; onProgress?: (answered: number) => void }) {
  const { tx } = useI18n();
  const [profile, setProfile] = useState<BrandProfile | null>(null);
  const [session, setSession] = useState<string | null>(null);
  const [chat, setChat] = useState<ChatTurn[]>([]);
  const [text, setText] = useState("");
  const { busy, error, run } = useAction();
  const [mode, setMode] = useState<InterviewMode>("ai");
  const [completed, setCompleted] = useState(false);
  const [editing, setEditing] = useState(false);
  const [profileSaved, setProfileSaved] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [refreshFailed, setRefreshFailed] = useState(false);
  const [loadingProfile, setLoadingProfile] = useState(hasProfile);
  const [profileLoadFailed, setProfileLoadFailed] = useState(false);
  const [profileRevision, setProfileRevision] = useState(0);
  const completionHeading = useRef<HTMLHeadingElement>(null);
  const sending = useRef(false);
  const mounted = useRef(true);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  useEffect(() => { if (completed) completionHeading.current?.focus(); }, [completed]);

  useEffect(() => {
    let active = true;
    if (hasProfile) {
      setLoadingProfile(true); setProfileLoadFailed(false);
      void businessApi.profile(business.id).then(value => { if (active) setProfile(value); }, () => { if (active) setProfileLoadFailed(true); })
        .finally(() => { if (active) setLoadingProfile(false); });
    } else setLoadingProfile(false);
    return () => { active = false; };
  }, [hasProfile, business.id, profileRevision]);

  const started = useRef(false);
  const start = async () => {
    const r = await run(() => businessApi.startInterview(business.id));
    if (r && mounted.current) { setSession(r.sessionId); setChat([{ role: "assistant", content: r.question }]); setProfile(null); setMode(r.mode ?? "ai"); setCompleted(false); setEditing(false); setProfileSaved(false); setRefreshFailed(false); }
  };
  // No profile yet: begin the interview straight away instead of asking for a click.
  useEffect(() => {
    if (!hasProfile && !started.current) { started.current = true; void start(); }
  }, [hasProfile]);
  const send = async (e: FormEvent) => {
    e.preventDefault();
    if (sending.current || !session || !text.trim()) return;
    sending.current = true;
    const answer = text.trim();
    setChat(messages => [...messages, { role: "user", content: answer }]); setText("");
    try {
      const result = await run(() => businessApi.answer(session, answer));
      if (!mounted.current) return;
      if (!result) { setChat(messages => messages.slice(0, -1)); setText(answer); return; }
      setMode(result.mode ?? mode);
      if (result.done) {
        setProfile(result.profile); setSession(null); setCompleted(true); setSyncing(true);
        try { await onChanged(); if (mounted.current) setRefreshFailed(false); }
        catch { if (mounted.current) setRefreshFailed(true); }
        finally { if (mounted.current) setSyncing(false); }
      } else setChat(messages => [...messages, { role: "assistant", content: result.question }]);
    } finally { sending.current = false; }
  };
  const proceed = async () => {
    if (syncing || busy) return;
    if (refreshFailed) {
      setSyncing(true);
      try { await onChanged(); if (!mounted.current) return; setRefreshFailed(false); }
      catch { return; }
      finally { if (mounted.current) setSyncing(false); }
    }
    onContinue();
  };

  const savedProfile = async (value: BrandProfile) => {
    setProfile(value); setEditing(false); setProfileSaved(true); setSyncing(true);
    try { await onChanged(); if (mounted.current) setRefreshFailed(false); }
    catch { if (mounted.current) setRefreshFailed(true); }
    finally { if (mounted.current) setSyncing(false); }
  };

  const answered = chat.filter((c) => c.role === "user").length;
  useEffect(() => { onProgress?.(answered); }, [answered, onProgress]);

  if (editing && profile) return <ProfileEditor businessId={business.id} profile={profile} onCancel={() => setEditing(false)} onSaved={savedProfile} />;
  if (profile && !session) {
    return (<div className="interview-panel">
      {completed && <InterviewCompleted guided={profile.source === "guided"} headingRef={completionHeading} />}
      {busy && <InterviewProcessing />}
      <div className="interview-next-step"><p>{syncing ? tx("Updating your workspace...") : tx("Review your details, then continue when you are ready.")}</p><div className="actions"><button onClick={proceed} disabled={busy || syncing}>{tx("Continue to marketing plan")}</button>{canEdit && <button className="secondary" onClick={() => { setEditing(true); setProfileSaved(false); }} disabled={busy || syncing}>{tx("Edit details")}</button>}<button className="secondary" onClick={start} disabled={busy || syncing}>{tx("Redo interview")}</button></div></div>
      {profileSaved && <p role="status" className="interview-mode-note">{tx("Changes saved. Your workspace will use these details.")}</p>}
      <ProfileView p={profile} />
      {refreshFailed && <p className="error" role="alert">{tx("Your profile is saved, but the workspace could not refresh. Continue to retry without repeating the interview.")}</p>}
      {error && <p role="alert" className="error">{error}</p>}
    </div>);
  }
  if (!session && busy) return <InterviewProcessing />;
  if (!session && loadingProfile) return <p role="status">{tx("Loading your brand profile...")}</p>;
  if (!session && profileLoadFailed) return <div className="card"><p role="alert" className="error">{tx("Your profile could not be loaded. Retry without starting a new interview.")}</p><button onClick={() => setProfileRevision(value => value + 1)}>{tx("Retry loading")}</button></div>;
  if (!session) {
    return (<div className="card hero"><div className="card-head"><h3><Icon name="chat" />{tx("AI interview")}</h3></div><p className="lead">{tx("Answer a few short questions so the AI can learn your brand. It takes about 5 minutes.")}</p>{error && <p role="alert" className="error">{error}</p>}<button onClick={start} disabled={busy}>{busy ? tx("Starting...") : tx("Start interview")}</button></div>);
  }
  return (
    <div className="card">
      {mode === "guided" && <p className="interview-mode-note" role="status">{tx("The AI is unavailable. We will finish with guided questions and save your real answers. No sample answers will be added.")}</p>}
      <div className="card-head"><h3><Icon name="chat" />{mode === "guided" ? tx("Guided interview") : tx("AI interview")}</h3><span className="badge brand">{tx("{count} answered", { count: answered })}</span></div>
      <p className="interview-question-progress">{tx("{count} of {total} answers submitted", { count: answered, total: INTERVIEW_MAX_ANSWERS })}</p>
      <div className="progress" aria-hidden="true"><i style={{ width: `${Math.min(100, (answered / INTERVIEW_MAX_ANSWERS) * 100)}%` }} /></div>
      <div className="chat">{chat.map((c, i) => (<div key={i} className={c.role}><AiText text={c.content} /></div>))}{busy && answered < INTERVIEW_MAX_ANSWERS && <p className="assistant muted" role="status"><span className="typing" aria-label={tx("Thinking")}><i /><i /><i /></span></p>}</div>
      {busy && answered >= INTERVIEW_MAX_ANSWERS && <InterviewProcessing final guided={mode === "guided"} />}
      <form onSubmit={send} className="inline">
        <input value={text} onChange={(e) => setText(e.target.value)} placeholder={tx("Type your answer")} aria-label={tx("Your answer")} disabled={busy} />
        <button disabled={busy || !text.trim()}>{tx("Send")}</button>
      </form>
      {error && <p role="alert" className="error">{error}</p>}
    </div>
  );
}
