import { mediaApi } from "../media/media.api";
import { postsApi } from "./posts.api";
import { publishingApi } from "../publishing/publishing.api";
import { useEffect, useState } from "react";
import type { Post, PostContent, PostImage } from "@aou/shared";

import { useAction } from "../../shared/hooks/useAction";
import { Icon } from "../../shared/ui";
import { GenerationHistory } from "./GenerationHistory";

export function Review({ post, onBack, onChange }: { post: Post; onBack: () => void; onChange: () => Promise<void> }) {
  const [images, setImages] = useState<PostImage[] | null>(null);
  const [url, setUrl] = useState<string | null>(null);
  const { busy, error, run } = useAction();
  useEffect(() => { void mediaApi.images(post.id).then(setImages, () => setImages([])); }, [post.id]);
  const first = images?.[0] ?? null;
  const firstId = first?.id;
  useEffect(() => {
    let u: string | null = null;
    if (firstId) void mediaApi.imageBlobUrl(firstId).then((x) => { u = x; setUrl(x); }, () => undefined);
    return () => { if (u) URL.revokeObjectURL(u); };
  }, [firstId]);
  const review = async (a: "approve" | "reject") => { if (await run(() => postsApi.reviewPost(post.id, a))) { await onChange(); onBack(); } };
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState<PostContent | null>(null);
  const [tags, setTags] = useState("");
  const [confirming, setConfirming] = useState(false);
  const [feedback, setFeedback] = useState("");
  const startEdit = () => {
    if (!post.content) return;
    setDraft({ ...post.content });
    setTags(post.content.hashtags.join(" "));
    setEditing(true);
  };
  const saveEdit = async () => {
    if (!draft) return;
    const content = { ...draft, hashtags: tags.split(/[\s,]+/).filter(Boolean) };
    if (await run(() => postsApi.editPost(post.id, content))) { setEditing(false); await onChange(); }
  };
  const regenerate = async () => { if (await run(() => postsApi.regeneratePost(post.id, feedback))) { await onChange(); onBack(); } };
  const exportPost = async () => {
    const u = await publishingApi.exportBlobUrl(post.id);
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
          <button className="secondary danger" onClick={() => review("reject")} disabled={busy || post.status !== "draft_ready"}>Reject</button>
          <button onClick={() => review("approve")} disabled={busy || post.status !== "draft_ready"}>Approve</button>
        </div>
      </div>
      <p className="muted note"><Icon name="bell" size={13} /> Approving marks the post ready to publish. Publish it from the studio card, or let its scheduled time send it.</p>
      {error && <p role="alert" className="error">{error}</p>}
      <div className="review-grid">
        <div className="card review-media">
          {url ? <img src={url} alt="Generated marketing visual" /> : <div className="placeholder big"><Icon name="image" size={40} /><span className="muted">No image yet. Generate one from the post card.</span></div>}
        </div>
        <div className="card">
          <div className="card-head"><h3>Post details</h3><span className="badge warn">{post.status === "rejected" ? "Rejected" : "Ready for review"}</span></div>
          <dl className="facts">
            <div className="fact"><dt>Platform</dt><dd><span className="badge brand">{post.channel ?? "default channel"}</span></dd></div>
            <div className="fact"><dt>Request</dt><dd>{post.request}</dd></div>
          </dl>
          {editing && draft ? (
            <div className="edit-form">
              <label>Headline<input value={draft.headline} onChange={(e) => setDraft({ ...draft, headline: e.target.value })} aria-label="Headline" /></label>
              <label>Post text<textarea rows={6} value={draft.body} onChange={(e) => setDraft({ ...draft, body: e.target.value })} aria-label="Post text" /></label>
              <label>Hashtags<input value={tags} onChange={(e) => setTags(e.target.value)} aria-label="Hashtags" placeholder="#winter #coffee" /></label>
              <label>Image prompt<textarea rows={2} value={draft.imagePrompt} onChange={(e) => setDraft({ ...draft, imagePrompt: e.target.value })} aria-label="Image prompt" /></label>
            </div>
          ) : post.content && (
            <div className="draft">
              <h4>{post.content.headline}</h4>
              <p style={{ whiteSpace: "pre-wrap" }}>{post.content.body}</p>
              {post.content.hashtags.length > 0 && <p className="hashtags">{post.content.hashtags.join(" ")}</p>}
            </div>
          )}
          <div className="actions">
            {editing ? (
              <>
                <button onClick={() => void saveEdit()} disabled={busy || !draft?.headline.trim() || !draft.body.trim() || !draft.imagePrompt.trim()}>Save changes</button>
                <button className="secondary" onClick={() => setEditing(false)} disabled={busy}>Cancel</button>
              </>
            ) : confirming ? (
              <>
                <label>What should change?<textarea aria-label="Regeneration feedback" value={feedback} onChange={(e) => setFeedback(e.target.value)} maxLength={4000} placeholder="Tell us what did not work and what you want instead." /></label>
                <button className="secondary danger" onClick={() => void regenerate()} disabled={busy || feedback.trim().length < 3}>Regenerate with feedback</button>
                <button className="secondary" onClick={() => setConfirming(false)} disabled={busy}>Keep it</button>
              </>
            ) : (
              <>
                <button className="secondary" onClick={startEdit} disabled={busy || !post.content || post.status !== "draft_ready"}>Edit Content</button>
                <button className="secondary" onClick={() => setConfirming(true)} disabled={busy}>Regenerate</button>
              </>
            )}
          </div>
        </div>
      </div>
      <GenerationHistory postId={post.id} />
    </>
  );
}
