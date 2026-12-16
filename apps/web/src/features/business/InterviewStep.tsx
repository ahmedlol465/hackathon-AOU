import { useI18n } from "../../shared/i18n";
import { businessApi } from "./business.api";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { brandProfile, type Business, type BrandProfile, type ChatTurn } from "@aou/shared";

import { useAction } from "../../shared/hooks/useAction";
import { Icon } from "../../shared/ui";
import { AiText } from "../../shared/ui/AiText";

/** How long the "saving your answers" state stays up, so the finish is seen and not just a jump. */
const FINISH_MS = 1600;
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

const asList = (items: string[]) => items.join(", ");
const parseList = (value: string, max = 20) => value.split(/[,،\n]+/).map((part) => part.trim()).filter(Boolean).slice(0, max);

/** The profile the owner can correct before the strategy is built from it. */
function ProfileEditor({ p, businessId, onSaved, onCancel }: { p: BrandProfile; businessId: string; onSaved: () => Promise<unknown>; onCancel: () => void }) {
  const { tx } = useI18n();
  const [draft, setDraft] = useState(p);
  const [validation, setValidation] = useState("");
  const { busy, error, run } = useAction();
  const field = <K extends keyof BrandProfile>(key: K, value: BrandProfile[K]) => setDraft((current) => ({ ...current, [key]: value }));

  const save = async () => {
    const parsed = brandProfile.safeParse(draft);
    if (!parsed.success) { setValidation(tx("A summary, an audience, a tone, a value proposition and a goal are needed before saving.")); return; }
    setValidation("");
    if (await run(() => businessApi.updateProfile(businessId, parsed.data))) { await onSaved(); onCancel(); }
  };

  return (
    <div className="card" data-testid="profile-editor">
      <div className="card-head"><h3><Icon name="pen" />{tx("Edit your brand profile")}</h3></div>
      <p className="muted">{tx("Change anything the interview got wrong. The strategy and the calendar are built from this.")}</p>
      <label>{tx("Summary")}<textarea rows={3} maxLength={1200} value={draft.summary} onChange={(e) => field("summary", e.target.value)} /></label>
      <label>{tx("Audience")}<input value={draft.audience} maxLength={500} onChange={(e) => field("audience", e.target.value)} /></label>
      <label>{tx("Tone (separate with commas)")}<input value={asList(draft.tone)} onChange={(e) => field("tone", parseList(e.target.value, 10))} /></label>
      <label>{tx("Value propositions (separate with commas)")}<input value={asList(draft.valueProps)} onChange={(e) => field("valueProps", parseList(e.target.value))} /></label>
      <label>{tx("Competitors (separate with commas)")}<input value={asList(draft.competitors)} onChange={(e) => field("competitors", parseList(e.target.value))} /></label>
      <label>{tx("Goals (separate with commas)")}<input value={asList(draft.goals)} onChange={(e) => field("goals", parseList(e.target.value))} /></label>
      <label>{tx("Colours (separate with commas)")}<input dir="ltr" value={asList(draft.colors)} onChange={(e) => field("colors", parseList(e.target.value, 10))} /></label>
      {validation && <p role="alert" className="error">{validation}</p>}
      {error && <p role="alert" className="error">{error}</p>}
      <div className="actions">
        <button onClick={save} disabled={busy}>{tx(busy ? "Saving..." : "Save profile")}</button>
        <button className="secondary" onClick={onCancel} disabled={busy}>{tx("Cancel")}</button>
      </div>
    </div>
  );
}

export function ProfileView({ p, businessId, onSaved }: { p: BrandProfile; businessId?: string; onSaved?: () => Promise<unknown> }) {
  const { tx } = useI18n();
  const [editing, setEditing] = useState(false);
  const [saved, setSaved] = useState(false);
  const list = (items: string[]) => (items.length ? items.join(", ") : "-");
  const canEdit = !!businessId && !!onSaved;
  if (editing && businessId && onSaved) return <ProfileEditor p={p} businessId={businessId} onSaved={async () => { setSaved(true); await onSaved(); }} onCancel={() => setEditing(false)} />;
  return (
    <div className="card" data-testid="profile">
      <div className="card-head"><h3><Icon name="user" />{tx("Brand profile")}</h3><span className="badge ok">{tx("Complete")}</span>{canEdit && <button className="link" onClick={() => setEditing(true)}>{tx("Edit")}</button>}</div>
      {saved && <p className="inline-notice" role="status">{tx("Saved. Your strategy and calendar will use the corrected profile.")}</p>}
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

/** Shown between the last answer and the profile, so the owner sees the AI is taking it in. */
function SavingAnswers() {
  const { tx } = useI18n();
  return (
    <div className="card finishing-card" role="status" aria-live="polite">
      <span className="spinner" aria-hidden="true" />
      <div>
        <h3>{tx("Saving what you told the AI")}</h3>
        <p className="muted">{tx("The interview is finished. Your answers are becoming your brand profile, then your strategy.")}</p>
      </div>
    </div>
  );
}

export function InterviewStep({ business, hasProfile, onChanged, onContinue, onProgress }: { business: Business; hasProfile: boolean; onChanged: () => Promise<unknown>; onContinue: () => void; onProgress?: (answered: number) => void }) {
  const { tx } = useI18n();
  const [profile, setProfile] = useState<BrandProfile | null>(null);
  const [session, setSession] = useState<string | null>(null);
  const [chat, setChat] = useState<ChatTurn[]>([]);
  const [text, setText] = useState("");
  const [finishing, setFinishing] = useState(false);
  const [source, setSource] = useState<"model" | "scripted" | null>(null);
  const [completed, setCompleted] = useState(false);
  const [profileLoadFailed, setProfileLoadFailed] = useState(false);
  const [profileRevision, setProfileRevision] = useState(0);
  const [refreshFailed, setRefreshFailed] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const { busy, error, run } = useAction();

  // A profile that exists but cannot be read must not fall through to the "start interview"
  // screen: that would open a second interview over a profile the owner already has.
  useEffect(() => {
    if (!hasProfile) { setProfileLoadFailed(false); return; }
    let active = true;
    setProfileLoadFailed(false);
    void businessApi.profile(business.id).then(
      (value) => { if (active) setProfile(value); },
      () => { if (active) setProfileLoadFailed(true); },
    );
    return () => { active = false; };
  }, [hasProfile, business.id, profileRevision]);
  const completionHeading = useRef<HTMLHeadingElement>(null);
  // The finish is a change of state, not a passing message: focus the heading so it is announced
  // and stays on screen, instead of a toast that disappears on a timer.
  useEffect(() => { if (completed) completionHeading.current?.focus(); }, [completed]);

  const started = useRef(false);
  const sending = useRef(false);
  const start = async () => {
    const r = await run(() => businessApi.startInterview(business.id));
    if (r) { setSession(r.sessionId); setChat([{ role: "assistant", content: r.question }]); setSource(r.source ?? "model"); setProfile(null); setCompleted(false); setRefreshFailed(false); }
  };
  // No profile yet: begin the interview straight away instead of asking for a click.
  useEffect(() => {
    if (!hasProfile && !started.current) { started.current = true; void start(); }
  }, [hasProfile]);
  const send = async (e: FormEvent) => {
    e.preventDefault();
    // The second click of a double click lands before React can disable the button, and it still
    // sees the typed answer, so it would submit the same answer twice. One answer, one request.
    if (sending.current || !session || !text.trim()) return;
    sending.current = true;
    const answer = text.trim();
    setChat((c) => [...c, { role: "user", content: answer }]); setText("");
    try {
      const r = await run(() => businessApi.answer(session, answer));
      if (!r) { setChat((messages) => messages.slice(0, -1)); setText(answer); return; }
      if (r.done) {
        // The interview is over: say so, hold the screen while the profile lands, then hand over.
        setFinishing(true); setSource(r.source ?? "model"); setSession(null);
        try {
          await Promise.all([onChanged(), wait(FINISH_MS)]);
          setRefreshFailed(false);
        } catch {
          // The profile is saved on the server; only the workspace refresh failed. The owner
          // retries from here instead of answering the interview again.
          setRefreshFailed(true);
        } finally {
          setProfile(r.profile); setFinishing(false); setCompleted(true);
        }
        return;
      }
      setSource(r.source ?? "model");
      setChat((c) => [...c, { role: "assistant", content: r.question }]);
    } finally { sending.current = false; }
  };

  const answered = chat.filter((c) => c.role === "user").length;
  useEffect(() => { onProgress?.(answered); }, [answered, onProgress]);

  /** Continuing after a failed refresh retries the refresh, and never resubmits the answer. */
  const proceed = async () => {
    if (syncing || busy) return;
    if (refreshFailed) {
      setSyncing(true);
      try { await onChanged(); setRefreshFailed(false); }
      catch { return; }
      finally { setSyncing(false); }
    }
    onContinue();
  };

  if (finishing) return <SavingAnswers />;
  if (profile && !session) {
    return (
      <>
        {completed && (
          <section className="interview-complete" role="status" aria-live="polite" aria-atomic="true">
            <h2 ref={completionHeading} tabIndex={-1}>{tx("Interview complete")}</h2>
            <p>{tx("Your brand profile is saved. Review it below, then continue when you are ready.")}</p>
          </section>
        )}
        {source === "scripted" && <p className="inline-notice" role="status">{tx("The AI service was unavailable, so the guided questions ran instead. Your profile was built from your answers; edit anything that is off.")}</p>}
        <ProfileView p={profile} businessId={business.id} onSaved={async () => { await businessApi.profile(business.id).then(setProfile, () => undefined); }} />
        {refreshFailed && <p role="alert" className="error">{tx("Your profile is saved, but the workspace could not refresh. Continue to retry without repeating the interview.")}</p>}
        <div className="actions"><button onClick={proceed} disabled={busy || syncing}>{tx("Create my experience")}</button><button className="secondary" onClick={start} disabled={busy || syncing}>{tx("Redo interview")}</button></div>
        {error && <p role="alert" className="error">{error}</p>}
      </>
    );
  }
  if (!session && profileLoadFailed) {
    return (
      <div className="card">
        <p role="alert" className="error">{tx("Your profile could not be loaded. Retry without starting a new interview.")}</p>
        <button onClick={() => setProfileRevision((value) => value + 1)}>{tx("Retry loading")}</button>
      </div>
    );
  }
  if (!session) {
    return (<div className="card hero"><div className="card-head"><h3><Icon name="chat" />{tx("AI interview")}</h3></div><p className="lead">{tx("Answer a few short questions so the AI can learn your brand. It takes about 5 minutes.")}</p>{error && <p role="alert" className="error">{error}</p>}<button onClick={start} disabled={busy}>{busy ? tx("Starting...") : tx("Start interview")}</button></div>);
  }
  return (
    <div className="card">
      <div className="card-head"><h3><Icon name="chat" />{tx("AI interview")}</h3><span className="badge brand">{tx("{count} answered", { count: answered })}</span></div>
      <div className="progress" aria-hidden="true"><i style={{ width: `${Math.min(100, (answered / 6) * 100)}%` }} /></div>
      {source === "scripted" && <p className="inline-notice">{tx("The AI service is unavailable, so the guided questions are running. Your answers are still saved.")}</p>}
      <div className="chat">{chat.map((c, i) => (<div key={i} className={c.role}><AiText text={c.content} /></div>))}{busy && <p className="assistant muted"><span className="typing" aria-label={tx("Thinking")}><i /><i /><i /></span></p>}</div>
      <form onSubmit={send} className="inline">
        <input value={text} onChange={(e) => setText(e.target.value)} placeholder={tx("Type your answer")} aria-label={tx("Your answer")} disabled={busy} />
        <button disabled={busy || !text.trim()}>{tx("Send")}</button>
      </form>
      {error && <p role="alert" className="error">{error}</p>}
    </div>
  );
}
