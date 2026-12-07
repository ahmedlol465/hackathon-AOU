import { useI18n } from "../../shared/i18n";
import { mediaApi } from "./media.api";
import { useCallback, useEffect, useState } from "react";
import type { PostImage } from "@aou/shared";

import type { BizData, Page } from "../../shared/model/workspace";
import { Locked } from "../../shared/ui/Locked";
import { useAction } from "../../shared/hooks/useAction";
import { Empty, Icon, Loading, Soon } from "../../shared/ui";

export function Media({ d, refresh, go }: { d: BizData; refresh: () => Promise<void>; go: (p: Page) => void }) {
  const { tx } = useI18n();
  const [pid, setPid] = useState<string | null>(null);
  const [images, setImages] = useState<PostImage[] | null>(null);
  const [sel, setSel] = useState(0);
  const [urls, setUrls] = useState<Record<string, string>>({});
  const { busy, error, run } = useAction();

  const eligible = d.posts.filter((p) => p.status === "draft_ready" || p.status === "approved");
  const post = eligible.find((p) => p.id === pid) ?? eligible[0] ?? null;
  const postId = post?.id;

  const loadImages = useCallback(async () => {
    if (!postId) { setImages(null); return; }
    setImages(await mediaApi.images(postId).catch(() => []));
  }, [postId]);
  useEffect(() => { setSel(0); void loadImages(); }, [loadImages]);

  useEffect(() => {
    let dead = false;
    const made: string[] = [];
    void (async () => {
      const map: Record<string, string> = {};
      for (const im of images ?? []) {
        try { const u = await mediaApi.imageBlobUrl(im.id); made.push(u); map[im.id] = u; } catch { /* keep placeholder */ }
      }
      if (!dead) setUrls(map);
    })();
    return () => { dead = true; made.forEach((u) => URL.revokeObjectURL(u)); };
  }, [images]);

  if (!d.loaded) return <Loading />;
  if (!post) {
    return (
      d.strategy?.status !== "approved" ? <Locked d={d} need="strategy" title={tx("Media")} go={go} /> : (
      <Empty icon="image" title={tx("No posts ready for images yet")}>
        <p>{tx("Images are generated for posts that are drafted or approved. Create a post in the Content Studio first.")}</p>
        <button onClick={() => go("studio")}>{tx("Go to Content Studio")}</button>
      </Empty>)
    );
  }

  const make = async () => { if (await run(() => mediaApi.makeImage(post.id))) await loadImages(); };
  const reviewImg = async (id: string, a: "approve" | "reject") => { if (await run(() => mediaApi.reviewImage(id, a))) { await loadImages(); await refresh(); } };
  const current = images?.[Math.min(sel, (images?.length ?? 1) - 1)] ?? null;

  return (
    <>
      <div className="page-title row">
        <div>
          <h2>{tx("Image Generation")}</h2>
          <p className="muted">{tx("Brand-aware visuals for your posts.")}</p>
        </div>
        <div className="actions title-actions">
          <button onClick={make} disabled={busy || (images?.length ?? 0) >= 5}>{busy ? tx("Generating image...") : tx("Generate Image")}</button>
        </div>
      </div>
      {error && <p role="alert" className="error">{error}</p>}
      <div className="media-grid">
        <div className="card">
          <div className="card-head"><h3><Icon name="pen" />{tx("Describe your image")}</h3></div>
          <label>{tx("Post")} <select value={post.id} onChange={(e) => setPid(e.target.value)} aria-label={tx("Post")}>
              {eligible.map((p) => <option key={p.id} value={p.id}>{p.request.slice(0, 60)}</option>)}
            </select>
          </label>
          <label>{tx("Brief")} <textarea value={post.request} readOnly rows={3} aria-label={tx("Brief")} />
          </label>
          <p className="muted note">{tx("The brief comes from the post. The AI adds your brand colours and tone by itself.")}</p>
          <span className="soon-wrap">
            <label>{tx("Tags")}<input placeholder={tx("e.g. Nature, Modern, Product")} disabled aria-label={tx("Tags (coming soon)")} /></label>
            <Soon />
          </span>
          <span className="soon-wrap">
            <label>{tx("Style")}<select disabled aria-label={tx("Style (coming soon)")}><option>{tx("Professional")}</option></select></label>
            <Soon />
          </span>
          <span className="soon-wrap">
            <label>{tx("Aspect ratio")}<select disabled aria-label={tx("Aspect ratio (coming soon)")}><option>{tx("Square (1:1)")}</option></select></label>
            <Soon />
          </span>
          <p className="muted note">{tx("Tags, styles and more aspect ratios are coming soon. Only square images for now.")}</p>
          <button onClick={make} disabled={busy || (images?.length ?? 0) >= 5}>{busy ? tx("Generating image...") : tx("Generate Image")}</button>
        </div>
        <div className="card">
          <div className="card-head">
            <h3><Icon name="image" />{tx("Preview")}</h3>
            {current && <span className={current.status === "approved" ? "badge ok" : "badge"}>{current.status}</span>}
          </div>
          {current && urls[current.id] ? (
            <img className="media-preview" src={urls[current.id]} alt={tx("Generated marketing visual")} />
          ) : (
            <div className="placeholder big"><Icon name="image" size={40} /><span className="muted">{images === null ? tx("Loading...") : tx("No image yet. Generate one.")}</span></div>
          )}
          {current && current.status === "draft" && (
            <div className="actions">
              <button onClick={() => reviewImg(current.id, "approve")} disabled={busy}>{tx("Approve image")}</button>
              <button className="secondary" onClick={() => reviewImg(current.id, "reject")} disabled={busy}>{tx("Reject")}</button>
            </div>
          )}
          {(images?.length ?? 0) > 0 && (
            <div className="thumbs">
              {(images ?? []).map((im, i) => (
                <button key={im.id} className={`thumb${i === sel ? " active" : ""}`} onClick={() => setSel(i)} aria-label={tx("Image {v0}", { v0: i + 1 })}>
                  {urls[im.id] ? <img src={urls[im.id]} alt="" /> : <Icon name="image" size={18} />}
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
    </>
  );
}
