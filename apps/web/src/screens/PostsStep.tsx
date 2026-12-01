import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import type { Business, CalendarEntry, Post, PostImage } from "@aou/shared";
import { api } from "../api";
import { useAction } from "../hooks";
import { Empty, Icon, Loading } from "../ui";

const WORKING = new Set(["queued", "researching", "writing"]);
const LABEL: Record<string, string> = { queued: "Queued", researching: "Researching", writing: "Writing", draft_ready: "Ready for review", approved: "Approved", rejected: "Rejected", failed: "Failed" };

function ImageCard({ img, onChange }: { img: PostImage; onChange: () => void }) {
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

function PostCard({ post, onChange }: { post: Post; onChange: () => void }) {
  const [images, setImages] = useState<PostImage[]>([]);
  const { busy, error, run } = useAction();
  const loadImages = useCallback(async () => { if (post.status === "draft_ready" || post.status === "approved") setImages(await api.images(post.id).catch(() => [])); }, [post.id, post.status]);
  useEffect(() => { void loadImages(); }, [loadImages]);

  const review = async (a: "approve" | "reject") => { if (await run(() => api.reviewPost(post.id, a))) onChange(); };
  const retry = async () => { if (await run(() => api.retryPost(post.id))) onChange(); };
  const makeImage = async () => { if (await run(() => api.makeImage(post.id))) await loadImages(); };

  return (
    <article className="card post" data-testid="post">
      <div className="post-head">
        <span className="badge brand">{post.channel ?? "default channel"}</span>
        <span className="req" title={post.request}>{post.request}</span>
        <span className={post.status === "approved" ? "badge ok" : post.status === "failed" ? "badge bad" : post.status === "draft_ready" ? "badge warn" : "badge"}>{LABEL[post.status] ?? post.status}</span>
      </div>
      {(() => {
        const hasImages = post.status === "draft_ready" || post.status === "approved";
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
              {post.status === "draft_ready" && (<div className="post-actions"><button onClick={() => review("approve")} disabled={busy}>Approve post</button><button className="secondary" onClick={() => review("reject")} disabled={busy}>Reject</button></div>)}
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

export function PostsStep({ business, strategyApproved }: { business: Business; strategyApproved: boolean }) {
  const [posts, setPosts] = useState<Post[] | null>(null);
  const [channels, setChannels] = useState<string[]>([]);
  const [ideas, setIdeas] = useState<CalendarEntry[]>([]);
  const [request, setRequest] = useState("");
  const [channel, setChannel] = useState("");
  const { busy, error, run } = useAction();
  const timer = useRef<ReturnType<typeof setTimeout>>();

  useEffect(() => { void api.calendar(business.id).then((c) => setIdeas(c.slice(0, 4)), () => undefined); }, [business.id]);
  const fromIdea = async (e: CalendarEntry) => {
    if (await run(() => api.requestPost(business.id, `${e.topic} (${e.pillar})`, e.channel))) await load();
  };
  const load = useCallback(async () => { setPosts(await api.posts(business.id).catch(() => [])); }, [business.id]);
  useEffect(() => { void load(); void api.strategy(business.id).then((s) => setChannels(s.strategy.channels), () => undefined); }, [load, business.id]);
  useEffect(() => {
    if (posts?.some((p) => WORKING.has(p.status))) timer.current = setTimeout(() => void load(), 2000);
    return () => clearTimeout(timer.current);
  }, [posts, load]);

  if (!strategyApproved) return <Empty icon="pen" title="Approve the strategy first">Then you can ask the AI for posts.</Empty>;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (await run(() => api.requestPost(business.id, request.trim(), channel || undefined))) { setRequest(""); await load(); }
  };

  return (
    <>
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
        <div className="card-head"><h3><Icon name="pen" /> Or write your own request</h3></div>
        <label>What should the post be about?<textarea value={request} onChange={(e) => setRequest(e.target.value)} rows={3} minLength={3} maxLength={1000} required placeholder="e.g. Announce our new winter menu with a warm, cozy feel" /></label>
        <label>Channel<select value={channel} onChange={(e) => setChannel(e.target.value)}><option value="">Default ({channels[0] ?? "first channel"})</option>{channels.map((c) => <option key={c}>{c}</option>)}</select></label>
        {error && <p role="alert" className="error">{error}</p>}
        <button disabled={busy || request.trim().length < 3}>{busy ? "Sending..." : "Create post"}</button>
      </form>
      {posts === null ? <Loading /> : posts.length === 0 ? <Empty icon="pen" title="No posts yet">Describe what you want above and the AI will research and write a draft.</Empty> : [...posts].reverse().map((p) => <PostCard key={p.id} post={p} onChange={load} />)}
    </>
  );
}
