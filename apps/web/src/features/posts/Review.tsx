import { useI18n } from "../../shared/i18n";
import { mediaApi } from "../media/media.api";
import { postsApi } from "./posts.api";
import { publishingApi } from "../publishing/publishing.api";
import { useEffect, useState } from "react";
import type { Post, PostContent, PostImage } from "@aou/shared";

import { useAction } from "../../shared/hooks/useAction";
import { Icon } from "../../shared/ui";
import { GenerationHistory } from "./GenerationHistory";
import { AiText } from "../../shared/ui/AiText";

export function Review({ post, onBack, onChange }: { post: Post; onBack: () => void; onChange: () => Promise<void> }) {
  const { tx } = useI18n();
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
    const u = await run(() => publishingApi.exportBlobUrl(post.id));
    if (!u) return;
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
          <button className="link back" onClick={onBack}><Icon name="arrow" size={13} />{tx("Back to studio")}</button>
          <h2>{tx("Review & Approve Content")}</h2>
          <p className="muted">{tx("Review the AI-generated content before it goes out.")}</p>
        </div>
        <div className="actions title-actions">
          {post.content && <button className="secondary" onClick={() => void exportPost()} disabled={busy}>{tx("Export")}</button>}
          <button className="secondary danger" onClick={() => review("reject")} disabled={busy || post.status !== "draft_ready"}>{tx("Reject")}</button>
          <button onClick={() => review("approve")} disabled={busy || post.status !== "draft_ready"}>{tx("Approve")}</button>
        </div>
      </div>
      <p className="muted note"><Icon name="bell" size={13} />{tx("Publishing to the platform is coming soon. Approving marks the post ready to publish.")}</p>
      {error && <p role="alert" className="error">{error}</p>}
      <div className="review-grid">
        <div className="card review-media">
          {url ? <img src={url} alt={tx("Generated marketing visual")} /> : <div className="placeholder big"><Icon name="image" size={40} /><span className="muted">{tx("No image yet. Generate one from the post card.")}</span></div>}
        </div>
        <div className="card">
          <div className="card-head"><h3>{tx("Post details")}</h3><span className="badge warn">{post.status === "rejected" ? tx("Rejected") : tx("Ready for review")}</span></div>
          <dl className="facts">
            <div className="fact"><dt>{tx("Platform")}</dt><dd><span className="badge brand">{post.channel ? tx(post.channel) : tx("default channel")}</span></dd></div>
            <div className="fact"><dt>{tx("Request")}</dt><dd>{post.request}</dd></div>
          </dl>
          {editing && draft ? (
            <div className="edit-form">
              <label>{tx("Headline")}<input value={draft.headline} onChange={(e) => setDraft({ ...draft, headline: e.target.value })} aria-label={tx("Headline")} /></label>
              <label>{tx("Post text")}<textarea rows={6} value={draft.body} onChange={(e) => setDraft({ ...draft, body: e.target.value })} aria-label={tx("Post text")} /></label>
              <label>{tx("Hashtags")}<input value={tags} onChange={(e) => setTags(e.target.value)} aria-label={tx("Hashtags")} placeholder={tx("#winter #coffee")} /></label>
              <label>{tx("Image prompt")}<textarea rows={2} value={draft.imagePrompt} onChange={(e) => setDraft({ ...draft, imagePrompt: e.target.value })} aria-label={tx("Image prompt")} /></label>
            </div>
          ) : post.content && (
            <div className="draft">
              <h4 dir="auto">{post.content.headline}</h4>
              <AiText text={post.content.body} />
              {post.content.hashtags.length > 0 && <p className="hashtags">{post.content.hashtags.join(" ")}</p>}
            </div>
          )}
          <div className="actions">
            {editing ? (
              <>
                <button onClick={() => void saveEdit()} disabled={busy || !draft?.headline.trim() || !draft.body.trim() || !draft.imagePrompt.trim()}>{tx("Save changes")}</button>
                <button className="secondary" onClick={() => setEditing(false)} disabled={busy}>{tx("Cancel")}</button>
              </>
            ) : confirming ? (
              <>
                <label>{tx("What should change?")}<textarea aria-label={tx("Regeneration feedback")} value={feedback} onChange={(e) => setFeedback(e.target.value)} maxLength={4000} placeholder={tx("Tell us what did not work and what you want instead.")} /></label>
                <button className="secondary danger" onClick={() => void regenerate()} disabled={busy || feedback.trim().length < 3}>{tx("Regenerate with feedback")}</button>
                <button className="secondary" onClick={() => setConfirming(false)} disabled={busy}>{tx("Keep it")}</button>
              </>
            ) : (
              <>
                <button className="secondary" onClick={startEdit} disabled={busy || !post.content || post.status !== "draft_ready"}>{tx("Edit Content")}</button>
                <button className="secondary" onClick={() => setConfirming(true)} disabled={busy}>{tx("Regenerate")}</button>
              </>
            )}
          </div>
        </div>
      </div>
      <GenerationHistory postId={post.id} />
    </>
  );
}
