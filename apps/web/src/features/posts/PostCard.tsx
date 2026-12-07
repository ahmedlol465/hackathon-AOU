import { mediaApi } from "../media/media.api";
import { postsApi } from "./posts.api";
import { publishingApi } from "../publishing/publishing.api";
import { analyticsApi } from "../analytics/analytics.api";
import { useCallback, useEffect, useState } from "react";
import type { Post, PostImage, PostMetrics } from "@aou/shared";

import { WORKING } from "../../shared/model/workspace";
import { useAction } from "../../shared/hooks/useAction";
import { Icon } from "../../shared/ui";
import { ImageCard } from "../media";
import { MetricsForm } from "./MetricsForm";
import { locale, t } from "../../shared/i18n";

const LABEL: Record<string, string> = { queued: "Queued", researching: "Researching", writing: "Writing", reviewing: "Persona review", draft_ready: "Ready for review", approved: "Approved", rejected: "Rejected", failed: "Failed", published: "Published" };

export function PostCard({ post, onChange, onReview }: { post: Post; onChange: () => void; onReview: () => void }) {
  const [images, setImages] = useState<PostImage[]>([]);
  const { busy, error, run } = useAction();
  const loadImages = useCallback(async () => { if (post.status === "draft_ready" || post.status === "approved" || post.status === "published") setImages(await mediaApi.images(post.id).catch(() => [])); }, [post.id, post.status]);
  useEffect(() => { void loadImages(); }, [loadImages]);

  const review = async (a: "approve" | "reject") => { if (await run(() => postsApi.reviewPost(post.id, a))) onChange(); };
  const retry = async () => { if (await run(() => postsApi.retryPost(post.id))) onChange(); };
  const makeImage = async () => { if (await run(() => mediaApi.makeImage(post.id))) await loadImages(); };
  const publish = async () => { if (await run(() => publishingApi.publishPost(post.id))) onChange(); };
  const [metrics, setMetrics] = useState<PostMetrics | null>(null);
  const [editing, setEditing] = useState(false);
  const [showFirst, setShowFirst] = useState(false);
  const shown = showFirst && post.firstDraft ? post.firstDraft : post.content;
  useEffect(() => { if (post.status === "published") void analyticsApi.metrics(post.id).then(setMetrics, () => setMetrics(null)); }, [post.id, post.status]);

  return (
    <article className="card post" data-testid="post">
      <div className="post-head">
        <span className="badge brand">{post.channel ?? t("default channel")}</span>
        {post.publishAt && <span className="badge" title={t("Scheduled publish time")}>{new Date(post.publishAt).toLocaleString(locale(), { dateStyle: "medium", timeStyle: "short" })}</span>}
        <span className="req" title={post.request}>{post.request}</span>
        <span className={post.status === "approved" || post.status === "published" ? "badge ok" : post.status === "failed" ? "badge bad" : post.status === "draft_ready" ? "badge warn" : "badge"}>{t(LABEL[post.status] ?? post.status)}</span>
      </div>
      {(() => {
        const hasImages = post.status === "draft_ready" || post.status === "approved" || post.status === "published";
        return (
          <div className={hasImages ? "post-body" : "post-body single"}>
            <div>
              {WORKING.has(post.status) && <p className="working"><span className="spinner" /> {t("The AI agents are working on this. It updates by itself.")}</p>}
              {shown && (
                <div className="draft">
                  {showFirst && post.firstDraft && <span className="badge">{t("First draft, before personas")}</span>}
                  <h4>{shown.headline}</h4>
                  <p style={{ whiteSpace: "pre-wrap" }}>{shown.body}</p>
                  {shown.hashtags.length > 0 && <p className="hashtags">{shown.hashtags.join(" ")}</p>}
                </div>
              )}
              {post.personaNotes && post.personaNotes.length > 0 && (
                <details className="persona-notes">
                  <summary>{t("Persona review")} ({post.personaNotes.length})</summary>
                  <ul>
                    {post.personaNotes.map((n, i) => (
                      <li key={i}><strong>{n.persona}</strong>{n.opinion ? `: ${n.opinion}` : ` ${t("approved it")}`}</li>
                    ))}
                  </ul>
                  {post.firstDraft && (
                    <button className="secondary small" onClick={() => setShowFirst(!showFirst)}>
                      {t(showFirst ? "Show updated post" : "Show first draft")}
                    </button>
                  )}
                </details>
              )}
              {post.status === "failed" && (<><p className="error">{post.error}</p><button onClick={retry} disabled={busy}>{t("Retry")}</button></>)}
              {post.status === "approved" && (
                <div className="post-actions">
                  <button onClick={publish} disabled={busy}>{t("Publish")}</button>
                </div>
              )}
              {post.status === "published" && (
                <>
                  <p className="muted note"><Icon name="check" size={13} /> {t("Published")}{post.publishedAt ? ` ${t("on")} ${new Date(post.publishedAt).toLocaleDateString(locale())}` : ""}.{post.externalUrl ? <> <a href={post.externalUrl} target="_blank" rel="noreferrer">{t("View on platform")}</a>.</> : ` ${t("No platform connected - use Export to post it yourself.")}`}</p>
                  {metrics && !editing ? (
                    <div className="metrics-view">
                      <span>{t("Reach")} <strong>{metrics.reach.toLocaleString(locale())}</strong></span>
                      <span>{t("Likes")} <strong>{metrics.likes}</strong></span>
                      <span>{t("Comments")} <strong>{metrics.comments}</strong></span>
                      <span>{t("Shares")} <strong>{metrics.shares}</strong></span>
                      {metrics.notes && <span>{metrics.notes}</span>}
                      <button className="secondary" onClick={() => setEditing(true)}>{t("Edit results")}</button>
                    </div>
                  ) : editing || !metrics ? (
                    <MetricsForm postId={post.id} initial={metrics} busy={busy} onSaved={(m) => { setMetrics(m); setEditing(false); }} />
                  ) : null}
                </>
              )}
              {post.status === "approved" && post.error && <p role="alert" className="error">{post.error}</p>}
              {(post.status === "draft_ready" || post.status === "rejected") && (
                <div className="post-actions">
                  {post.status === "draft_ready" && <button onClick={() => review("approve")} disabled={busy}>{t("Approve post")}</button>}
                  <button className="secondary" onClick={onReview}>{t("Review")}</button>
                  {post.status === "draft_ready" && <button className="secondary" onClick={() => review("reject")} disabled={busy}>{t("Reject")}</button>}
                </div>
              )}
              {error && <p role="alert" className="error">{error}</p>}
            </div>
            {hasImages && (
              <div className="images">
                {images.map((i) => <ImageCard key={i.id} img={i} onChange={loadImages} />)}
                {images.length === 0 && <div className="image-empty"><Icon name="image" size={28} /><span>{t("No image yet")}</span></div>}
                {images.length < 5 && <button className={images.length ? "secondary" : ""} onClick={makeImage} disabled={busy}>{t(busy ? "Generating image..." : images.length ? "Generate another image" : "Generate image")}</button>}
              </div>
            )}
          </div>
        );
      })()}
    </article>
  );
}
