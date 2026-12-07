import { dateLocale, useI18n } from "../../shared/i18n";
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
import { AiText } from "../../shared/ui/AiText";
import { generationErrorMessage } from "../../shared/api/http";

const LABEL: Record<string, string> = { queued: "Queued", researching: "Researching", writing: "Writing", reviewing: "Persona review", draft_ready: "Ready for review", approved: "Approved", rejected: "Rejected", failed: "Failed", published: "Published" };

export function PostCard({ post, onChange, onReview }: { post: Post; onChange: () => void; onReview: () => void }) {
  const { tx } = useI18n();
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
        <span className="badge brand">{post.channel ? tx(post.channel) : tx("default channel")}</span>
        {post.publishAt && <span className="badge" title={tx("Scheduled publish time")}>{new Date(post.publishAt).toLocaleString(dateLocale(), { dateStyle: "medium", timeStyle: "short" })}</span>}
        <span className="req" title={post.request}>{post.request}</span>
        <span className={post.status === "approved" || post.status === "published" ? "badge ok" : post.status === "failed" ? "badge bad" : post.status === "draft_ready" ? "badge warn" : "badge"}>{tx(LABEL[post.status] ?? post.status)}</span>
      </div>
      {(() => {
        const hasImages = post.status === "draft_ready" || post.status === "approved" || post.status === "published";
        return (
          <div className={hasImages ? "post-body" : "post-body single"}>
            <div>
              {WORKING.has(post.status) && <p className="working"><span className="spinner" />{tx("The AI agents are working on this. It updates by itself.")}</p>}
              {post.publishAt && post.status !== "published" && <p className="muted small">{tx("The selected time is a reminder. Publishing still requires a manual action.")}</p>}
              {shown && (
                <div className="draft">
                  {showFirst && post.firstDraft && <span className="badge">{tx("First draft, before personas")}</span>}
                  <h4 dir="auto">{shown.headline}</h4>
                  <AiText text={shown.body} />
                  {shown.hashtags.length > 0 && <p className="hashtags">{shown.hashtags.join(" ")}</p>}
                </div>
              )}
              {post.personaNotes && post.personaNotes.length > 0 && (
                <section className="persona-preview">
                  <div className="card-head"><h4>{tx("Recent audience feedback")}</h4><button className="secondary small" onClick={onReview}>{tx("View personas and review rounds")}</button></div>
                  <div className="persona-preview-grid">
                    {post.personaNotes.slice(-3).map((n, i) => <article key={i}><strong dir="auto">{n.persona.replace(/\s*\(round \d+\)$/, "")}</strong><AiText text={n.opinion} /></article>)}
                  </div>
                  {post.firstDraft && (
                    <button className="secondary small" onClick={() => setShowFirst(!showFirst)}>
                      {showFirst ? tx("Show updated post") : tx("Show first draft")}
                    </button>
                  )}
                </section>
              )}
              {post.status === "failed" && (<><p className="error" role="alert">{generationErrorMessage(post.error)}</p><button onClick={retry} disabled={busy}>{tx("Retry")}</button></>)}
              {post.status === "approved" && (
                <div className="post-actions">
                  <button onClick={publish} disabled={busy}>{tx("Publish")}</button>
                </div>
              )}
              {post.status === "published" && (
                <>
                  <p className="muted note"><Icon name="check" size={13} />{tx("Published")}{post.publishedAt ? tx(" on {v0}", { v0: new Date(post.publishedAt).toLocaleDateString(dateLocale()) }) : ""}.{post.externalUrl ? <> <a href={post.externalUrl} target="_blank" rel="noreferrer">{tx("View on platform")}</a>.</> : tx(" No platform connected - use Export to post it yourself.")}</p>
                  {metrics && !editing ? (
                    <div className="metrics-view">
                      <span>{tx("Reach")} <strong>{metrics.reach.toLocaleString()}</strong></span>
                      <span>{tx("Likes")} <strong>{metrics.likes}</strong></span>
                      <span>{tx("Comments")} <strong>{metrics.comments}</strong></span>
                      <span>{tx("Shares")} <strong>{metrics.shares}</strong></span>
                      {metrics.notes && <span>{metrics.notes}</span>}
                      <button className="secondary" onClick={() => setEditing(true)}>{tx("Edit results")}</button>
                    </div>
                  ) : editing || !metrics ? (
                    <MetricsForm postId={post.id} initial={metrics} busy={busy} onSaved={(m) => { setMetrics(m); setEditing(false); }} />
                  ) : null}
                </>
              )}
              {post.status === "approved" && post.error && <p role="alert" className="error">{generationErrorMessage(post.error)}</p>}
              {(post.status === "draft_ready" || post.status === "rejected") && (
                <div className="post-actions">
                  {post.status === "draft_ready" && <button onClick={() => review("approve")} disabled={busy}>{tx("Approve post")}</button>}
                  <button className="secondary" onClick={onReview}>{tx("Review")}</button>
                  {post.status === "draft_ready" && <button className="secondary" onClick={() => review("reject")} disabled={busy}>{tx("Reject")}</button>}
                </div>
              )}
              {error && <p role="alert" className="error">{error}</p>}
            </div>
            {hasImages && (
              <div className="images">
                {images.map((i) => <ImageCard key={i.id} img={i} onChange={loadImages} />)}
                {images.length === 0 && <div className="image-empty"><Icon name="image" size={28} /><span>{tx("No image yet")}</span></div>}
                {post.status !== "published" && images.length < 5 && <button className={images.length ? "secondary" : ""} onClick={makeImage} disabled={busy}>{busy ? tx("Generating image...") : images.length ? tx("Generate another image") : tx("Generate image")}</button>}
              </div>
            )}
          </div>
        );
      })()}
    </article>
  );
}
