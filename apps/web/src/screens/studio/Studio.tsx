import { useState, type FormEvent } from "react";
import type { Business, CalendarEntry } from "@aou/shared";
import { api } from "../../api";
import { WORKING, type BizData, type Page } from "../../data";
import { Locked } from "../Locked";
import { useAction } from "../../hooks";
import { Empty, Icon, Loading } from "../../ui";
import { PostCard } from "./PostCard";
import { Review } from "./Review";

const STEPS = ["Request", "Research", "Analyze", "Create"];
const PROGRESS_LINES = ["Understanding your request", "Researching trends and competitors", "Analyzing the research", "Writing the post"];
const STAGE: Record<string, number> = { queued: 1, researching: 2, writing: 3, draft_ready: 4, approved: 4, published: 4, rejected: 4, failed: 1 };

export function Studio({ business, d, refresh, go }: { business: Business; d: BizData; refresh: () => Promise<void>; go: (p: Page) => void }) {
  const [request, setRequest] = useState("");
  const [channel, setChannel] = useState("");
  const [reviewId, setReviewId] = useState<string | null>(null);
  const { busy, error, run } = useAction();

  if (!d.loaded) return <Loading />;
  if (d.strategy?.status !== "approved") return <Locked d={d} need="strategy" title="Content Studio" go={go} />;

  const channels = d.strategy.strategy.channels;
  const ideas = d.calendar.slice(0, 4);
  const posts = d.posts;
  const latest = posts[posts.length - 1] ?? null;
  const stage = latest ? STAGE[latest.status] ?? 0 : 0;
  const working = !latest || WORKING.has(latest.status) || latest.status === "failed";
  const reviewPost = posts.find((p) => p.id === reviewId) ?? null;
  if (reviewPost) return <Review post={reviewPost} onBack={() => setReviewId(null)} onChange={refresh} />;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (await run(() => api.requestPost(business.id, request.trim(), channel || undefined))) { setRequest(""); await refresh(); }
  };
  const fromIdea = async (e: CalendarEntry) => {
    if (await run(() => api.requestPost(business.id, `${e.topic} (${e.pillar})`, e.channel))) await refresh();
  };

  return (
    <>
      <div className="page-title">
        <h2>AI Content Studio</h2>
        <p className="muted">Create content with your multi-agent AI team.</p>
      </div>
      <ol className="pipe" aria-label="Creation stages">
        {STEPS.map((s, i) => {
          const state = i < stage ? "done" : i === stage && working ? "active" : i === 0 && !latest ? "active" : "todo";
          return (
            <li key={s} className={state}>
              <span className="num">{state === "done" ? <Icon name="check" size={12} /> : i + 1}</span>
              <span className="step-label">{s}</span>
              {i < STEPS.length - 1 && <i className="line" aria-hidden="true" />}
            </li>
          );
        })}
      </ol>
      <div className="studio-grid">
        <div>
          {ideas.length > 0 && (
            <div className="card ideas">
              <div className="card-head"><h3><Icon name="cal" /> From your calendar</h3><span className="muted">One click drafts the post</span></div>
              <ul className="idea-list">
                {ideas.map((e) => (
                  <li key={e.id}>
                    <span className="idea-date">{e.date}</span>
                    <span className="idea-topic">{e.topic}<small className="muted"> {e.channel}</small></span>
                    <button className="secondary" onClick={() => fromIdea(e)} disabled={busy} aria-label={`Draft post: ${e.topic}`}>Draft</button>
                  </li>
                ))}
              </ul>
            </div>
          )}
          <form className="card" onSubmit={submit}>
            <div className="card-head"><h3><Icon name="pen" /> What kind of post would you like to create?</h3></div>
            <label>What should the post be about?<textarea value={request} onChange={(e) => setRequest(e.target.value)} rows={3} minLength={3} maxLength={1000} required placeholder="e.g. Announce our new winter menu with a warm, cozy feel" /></label>
            <label>Channel<select value={channel} onChange={(e) => setChannel(e.target.value)}><option value="">Default ({channels[0] ?? "first channel"})</option>{channels.map((c) => <option key={c}>{c}</option>)}</select></label>
            {error && <p role="alert" className="error">{error}</p>}
            <button disabled={busy || request.trim().length < 3}>{busy ? "Sending..." : "Create post"}</button>
          </form>
          {posts.length === 0 ? <Empty icon="pen" title="No posts yet">Describe what you want above and the AI will research and write a draft.</Empty> : [...posts].reverse().map((p) => <PostCard key={p.id} post={p} onChange={() => void refresh()} onReview={() => setReviewId(p.id)} />)}
        </div>
        <aside className="card live">
          <div className="card-head"><h3><Icon name="bot" /> Live progress</h3></div>
          {!latest ? (
            <p className="muted">Send a request and the agents get to work. Their progress shows here.</p>
          ) : (
            <ul className="live-list">
              {PROGRESS_LINES.map((t, i) => {
                const state = i < stage ? "done" : i === stage && WORKING.has(latest.status) ? "run" : i === stage && latest.status === "failed" ? "fail" : "todo";
                return (
                  <li key={t} className={state}>
                    <span className="live-ico">
                      {state === "done" ? <Icon name="check" size={11} /> : state === "run" ? <span className="spinner small" /> : state === "fail" ? "!" : <span className="circle" />}
                    </span>
                    {t}
                  </li>
                );
              })}
            </ul>
          )}
          <div className="live-note"><Icon name="wand" size={14} /><span>The agents research first, then write. Usually under a minute.</span></div>
        </aside>
      </div>
    </>
  );
}
