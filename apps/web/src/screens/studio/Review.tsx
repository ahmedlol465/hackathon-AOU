import { useEffect, useState } from "react";
import type { Post, PostImage } from "@aou/shared";
import { api } from "../../api";
import { useAction } from "../../hooks";
import { Icon, Soon } from "../../ui";

export function Review({ post, onBack, onChange }: { post: Post; onBack: () => void; onChange: () => Promise<void> }) {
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
