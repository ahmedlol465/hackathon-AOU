import { useCallback, useEffect, useState, type FormEvent } from "react";
import type { Business, CalendarEntry, Post, PostImage, PostMetrics } from "@aou/shared";
import { api } from "../api";
import { WORKING, type BizData, type Page } from "../data";
import { Locked } from "./Locked";
import { useAction } from "../hooks";
import { Empty, Icon, Loading, Soon } from "../ui";

const LABEL: Record<string, string> = { queued: "Queued", researching: "Researching", writing: "Writing", draft_ready: "Ready for review", approved: "Approved", rejected: "Rejected", failed: "Failed", published: "Published" };
const STEPS = ["Request", "Research", "Analyze", "Create"];
const PROGRESS_LINES = ["Understanding your request", "Researching trends and competitors", "Analyzing the research", "Writing the post"];
// Real pipeline: queued -> researching -> writing -> draft_ready. Map it onto the 4 display stages.
const STAGE: Record<string, number> = { queued: 1, researching: 2, writing: 3, draft_ready: 4, approved: 4, published: 4, rejected: 4, failed: 1 };

export function ImageCard({ img, onChange }: { img: PostImage; onChange: () => void }) {
  const [url, setUrl] = useState<string | null>(null);
  const { busy, error, run } = useAction();
  useEffect(() => { let u: string | null = null; void api.imageBlobUrl(img.id).then((x) => { u = x; setUrl(x); }, () => undefined); return () => { if (u) URL.revokeObjectURL(u); }; }, [img.id]);
  const review = async (a: "approve" | "reject") => { if (await run(() => api.reviewImage(img.id, a))) onChange(); };
  return (
    <figure className="image">
      {url ? <img src={url} alt="Generated marketing visual" /> : <div className="placeholder"><Icon name="image" size={28} /></div>}
      <figcaption>
        <span className={img.status === "approved" ? "badge ok" : "badge"}>{img.status}</span>
        {img.status === "draft" && (<> <button onClick={() => review("approve")} disabled={busy}>Approve image</button> <button className="secondary" onClick={() => review("reject")} disabled={busy}>Reject</button></>)}
        {error && <span role="alert" className="error"> {error}</span>}
      </figcaption>
    </figure>
  );
}

function PostCard({ post, onChange, onReview }: { post: Post; onChange: () => void; onReview: () => void }) {
  const [images, setImages] = useState<PostImage[]>([]);
  const { busy, error, run } = useAction();
  const loadImages = useCallback(async () => { if (post.status === "draft_ready" || post.status === "approved" || post.status === "published") setImages(await api.images(post.id).catch(() => [])); }, [post.id, post.status]);
  useEffect(() => { void loadImages(); }, [loadImages]);

  const review = async (a: "approve" | "reject") => { if (await run(() => api.reviewPost(post.id, a))) onChange(); };
  const retry = async () => { if (await run(() => api.retryPost(post.id))) onChange(); };
  const makeImage = async () => { if (await run(() => api.makeImage(post.id))) await loadImages(); };
  const publish = async () => { if (await run(() => api.publishPost(post.id))) onChange(); };
  const [metrics, setMetrics] = useState<PostMetrics | null>(null);
  const [editing, setEditing] = useState(false);
  useEffect(() => { if (post.status === "published") void api.metrics(post.id).then(setMetrics, () => setMetrics(null)); }, [post.id, post.status]);

  return (
    <article className="card post" data-testid="post">
      <div className="post-head">
        <span className="badge brand">{post.channel ?? "default channel"}</span>
        <span className="req" title={post.request}>{post.request}</span>
        <span className={post.status === "approved" || post.status === "published" ? "badge ok" : post.status === "failed" ? "badge bad" : post.status === "draft_ready" ? "badge warn" : "badge"}>{LABEL[post.status] ?? post.status}</span>
      </div>
      {(() => {
        const hasImages = post.status === "draft_ready" || post.status === "approved" || post.status === "published";
        return (
          <div className={hasImages ? "post-body" : "post-body single"}>
            <div>
              {WORKING.has(post.status) && <p className="working"><span className="spinner" /> The AI agents are working on this. It updates by itself.</p>}
              {post.content && (
                <div className="draft">
                  <h4>{post.content.headline}</h4>
                  <p style={{ whiteSpace: "pre-wrap" }}>{post.content.body}</p>
                  {post.content.hashtags.length > 0 && <p className="hashtags">{post.content.hashtags.join(" ")}</p>}
                </div>
              )}
              {post.status === "failed" && (<><p className="error">{post.error}</p><button onClick={retry} disabled={busy}>Retry</button></>)}
              {post.status === "approved" && (
                <div className="post-actions">
                  <button onClick={publish} disabled={busy}>Publish</button>
                </div>
              )}
              {post.status === "published" && (
                <>
                  <p className="muted note"><Icon name="check" size={13} /> Published{post.publishedAt ? ` on ${new Date(post.publishedAt).toLocaleDateString()}` : ""}.{post.externalUrl ? <> <a href={post.externalUrl} target="_blank" rel="noreferrer">View on platform</a>.</> : " No platform connected - use Export to post it yourself."}</p>
                  {metrics && !editing ? (
                    <div className="metrics-view">
                      <span>Reach <strong>{metrics.reach.toLocaleString()}</strong></span>
                      <span>Likes <strong>{metrics.likes}</strong></span>
                      <span>Comments <strong>{metrics.comments}</strong></span>
                      <span>Shares <strong>{metrics.shares}</strong></span>
                      {metrics.notes && <span>{metrics.notes}</span>}
                      <button className="secondary" onClick={() => setEditing(true)}>Edit results</button>
                    </div>
                  ) : editing || !metrics ? (
                    <MetricsForm postId={post.id} initial={metrics} busy={busy} onSaved={(m) => { setMetrics(m); setEditing(false); }} />
                  ) : null}
                </>
              )}
              {post.status === "approved" && post.error && <p role="alert" className="error">{post.error}</p>}
              {post.status === "draft_ready" && (
                <div className="post-actions">
                  <button onClick={() => review("approve")} disabled={busy}>Approve post</button>
                  <button className="secondary" onClick={onReview}>Review</button>
                  <button className="secondary" onClick={() => review("reject")} disabled={busy}>Reject</button>
                </div>
              )}
              {error && <p role="alert" className="error">{error}</p>}
            </div>
            {hasImages && (
              <div className="images">
                {images.map((i) => <ImageCard key={i.id} img={i} onChange={loadImages} />)}
                {images.length === 0 && <div className="image-empty"><Icon name="image" size={28} /><span>No image yet</span></div>}
                {images.length < 5 && <button className={images.length ? "secondary" : ""} onClick={makeImage} disabled={busy}>{busy ? "Generating image..." : images.length ? "Generate another image" : "Generate image"}</button>}
              </div>
            )}
          </div>
        );
      })()}
    </article>
  );
}

function Review({ post, onBack, onChange }: { post: Post; onBack: () => void; onChange: () => Promise<void> }) {
  const [images, setImages] = useState<PostImage[] | null>(null);
  const [url, setUrl] = useState<string | null>(null);
  const { busy, error, run } = useAction();
  useEffect(() => { void api.images(post.id).then(setImages, () => setImages([])); }, [post.id]);
  const first = images?.[0] ?? null;
  const firstId = first?.id;
  useEffect(() => {
    let u: string | null = null;
    if (firstId) void api.imageBlobUrl(firstId).then((x) => { u = x; setUrl(x); }, () => undefined);
    return () => { if (u) URL.revokeObjectURL(u); };
  }, [firstId]);
  const review = async (a: "approve" | "reject") => { if (await run(() => api.reviewPost(post.id, a))) { await onChange(); onBack(); } };
  const exportPost = async () => {
    const u = await api.exportBlobUrl(post.id);
    const a = document.createElement("a");
    a.href = u;
    a.download = `post-${post.id}.zip`;
    a.click();
    URL.revokeObjectURL(u);
  };

  return (
    <>
      <div className="page-title row">
        <div>
          <button className="link back" onClick={onBack}><Icon name="arrow" size={13} /> Back to studio</button>
          <h2>Review &amp; Approve Content</h2>
          <p className="muted">Review the AI-generated content before it goes out.</p>
        </div>
        <div className="actions title-actions">
          {post.content && <button className="secondary" onClick={() => void exportPost()} disabled={busy}>Export</button>}
          <button className="secondary danger" onClick={() => review("reject")} disabled={busy}>Reject</button>
          <button onClick={() => review("approve")} disabled={busy}>Approve</button>
        </div>
      </div>
      <p className="muted note"><Icon name="bell" size={13} /> Publishing to the platform is coming soon. Approving marks the post ready to publish.</p>
      {error && <p role="alert" className="error">{error}</p>}
      <div className="review-grid">
        <div className="card review-media">
          {url ? <img src={url} alt="Generated marketing visual" /> : <div className="placeholder big"><Icon name="image" size={40} /><span className="muted">No image yet. Generate one from the post card.</span></div>}
        </div>
        <div className="card">
          <div className="card-head"><h3>Post details</h3><span className="badge warn">Ready for review</span></div>
          <dl className="facts">
            <div className="fact"><dt>Platform</dt><dd><span className="badge brand">{post.channel ?? "default channel"}</span></dd></div>
            <div className="fact"><dt>Request</dt><dd>{post.request}</dd></div>
          </dl>
          {post.content && (
            <div className="draft">
              <h4>{post.content.headline}</h4>
              <p style={{ whiteSpace: "pre-wrap" }}>{post.content.body}</p>
              {post.content.hashtags.length > 0 && <p className="hashtags">{post.content.hashtags.join(" ")}</p>}
            </div>
          )}
          <div className="actions">
            <span className="soon-wrap"><button className="secondary" disabled title="Coming soon">Edit Content</button><Soon /></span>
            <span className="soon-wrap"><button className="secondary" disabled title="Coming soon">Regenerate</button><Soon /></span>
          </div>
        </div>
      </div>
    </>
  );
}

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

function MetricsForm({ postId, initial, busy, onSaved }: { postId: string; initial: PostMetrics | null; busy: boolean; onSaved: (m: PostMetrics) => void }) {
  const [form, setForm] = useState({
    reach: String(initial?.reach ?? ""), likes: String(initial?.likes ?? ""),
    comments: String(initial?.comments ?? ""), shares: String(initial?.shares ?? ""), notes: initial?.notes ?? "",
  });
  const { error, run } = useAction();
  const num = (v: string) => Math.max(0, Math.floor(Number(v) || 0));
  const save = async (e: FormEvent) => {
    e.preventDefault();
    const m = await run(() => api.saveMetrics(postId, { reach: num(form.reach), likes: num(form.likes), comments: num(form.comments), shares: num(form.shares), ...(form.notes.trim() ? { notes: form.notes.trim() } : {}) }));
    if (m) onSaved(m);
  };
  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement>) => setForm({ ...form, [k]: e.target.value });
  return (
    <form className="metrics-form" onSubmit={save}>
      <label>Reach<input inputMode="numeric" value={form.reach} onChange={set("reach")} aria-label="Reach" /></label>
      <label>Likes<input inputMode="numeric" value={form.likes} onChange={set("likes")} aria-label="Likes" /></label>
      <label>Comments<input inputMode="numeric" value={form.comments} onChange={set("comments")} aria-label="Comments" /></label>
      <label>Shares<input inputMode="numeric" value={form.shares} onChange={set("shares")} aria-label="Shares" /></label>
      <label className="wide">Notes<input value={form.notes} onChange={set("notes")} aria-label="Notes" placeholder="What worked? (optional)" /></label>
      <div className="wide">
        <button type="submit" disabled={busy}>Save results</button>
        {error && <p role="alert" className="error">{error}</p>}
      </div>
    </form>
  );
}
