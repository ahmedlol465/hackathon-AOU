import { useCallback, useEffect, useState } from "react";
import { overLimit, type Business, type Post, type PostContent, type PostImage, type PostMetrics } from "@aou/shared";
import { analyticsApi } from "../analytics/analytics.api";
import { mediaApi } from "../media/media.api";
import { ImageCard } from "../media";
import { publishingApi } from "../publishing/publishing.api";
import { postsApi } from "./posts.api";
import { useI18n } from "../../shared/i18n";
import { useAction } from "../../shared/hooks/useAction";
import { Icon } from "../../shared/ui";
import { PostStatus } from "../../shared/ui/PostStatus";
import { AiText } from "../../shared/ui/AiText";
import { GenerationHistory } from "./GenerationHistory";
import { MetricsForm } from "./MetricsForm";
import { PostPreview } from "./generation/PostPreview";

/** What the channel will accept, counted the way that channel counts, shown where the post is read. */
function Length({ content, channel }: { content: PostContent; channel?: string }) {
  const { tx } = useI18n();
  const { length, limit, over } = overLimit(content, channel);
  return <p className={`char-count${over ? " over" : ""}`} role="status" aria-live="polite">{tx("{n} of {max} characters", { n: length, max: limit })}{over ? ` · ${tx("Over the limit for this channel")}` : ""}</p>;
}

export function Review({ post, business, onBack, onChange, onRegenerated, showHistory = true, originalContent, rationale }: {
  post: Post; business?: Pick<Business, "name">; onBack: () => void; onChange: () => Promise<void>; onRegenerated?: () => void; showHistory?: boolean; originalContent?: PostContent | null; rationale?: string;
}) {
  const { tx } = useI18n();
  const [images, setImages] = useState<PostImage[]>([]);
  const [metrics, setMetrics] = useState<PostMetrics | null>(null);
  const [editingMetrics, setEditingMetrics] = useState(false);
  useEffect(() => { let active = true; if (post.status === "published") void analyticsApi.metrics(post.id).then(value => { if (active) setMetrics(value); }, () => undefined); return () => { active = false; }; }, [post.id, post.status]);
  const [draft, setDraft] = useState<PostContent | null>(null), [tags, setTags] = useState("");
  const [confirming, setConfirming] = useState(false), [feedback, setFeedback] = useState("");
  const { busy, error, run } = useAction();
  const loadImages = useCallback(async () => { const loaded = await mediaApi.images(post.id); setImages(loaded); }, [post.id]);
  useEffect(() => { let active = true; void mediaApi.images(post.id).then(loaded => { if (active) setImages(loaded); }, () => undefined); return () => { active = false; }; }, [post.id]);
  const review = async (action: "approve" | "reject") => { if (await run(() => postsApi.reviewPost(post.id, action))) await onChange(); };
  const regenerate = async () => { if (await run(() => postsApi.regeneratePost(post.id, feedback))) { setConfirming(false); await onChange(); if (onRegenerated) onRegenerated(); else onBack(); } };
  const save = async () => { if (!draft) return; const content = { ...draft, hashtags: tags.split(/[\s,]+/).filter(Boolean) }; if (await run(() => postsApi.editPost(post.id, content))) { setDraft(null); await onChange(); } };
  const makeImage = async () => { if (await run(() => mediaApi.makeImage(post.id))) await run(loadImages); };
  const exportPost = async () => { const url = await run(() => publishingApi.exportBlobUrl(post.id)); if (!url) return; const anchor = document.createElement("a"); anchor.href = url; anchor.download = `post-${post.id}.zip`; anchor.click(); setTimeout(() => URL.revokeObjectURL(url), 1000); };
  const edited = originalContent && JSON.stringify(post.content) !== JSON.stringify(originalContent);
  return <section className="final-review" data-testid="post"><div className="section-heading"><div><span className="eyebrow">{tx("The human decision")}</span><h2>{tx("Review & Approve Content")}</h2></div><PostStatus status={post.status} /></div>
    <p className="muted">{tx("Review the AI-generated content before it goes out.")}</p><p className="methodology-note">{tx("Final V3 has no fourth audience review. Round 3 scores describe V2.")}</p>
    {edited && <p className="inline-notice">{tx("Edited after generation. Audience scores belong to the saved frozen drafts, not this edited text.")}</p>}
    {error && <p className="error" role="alert">{error}</p>}
    <div className="final-review-grid"><div className="final-editor"><div className="card-head"><h3>{tx("Post details")}</h3><span className="badge">{post.channel ? tx(post.channel) : tx("Post")}</span></div>{draft ? <div className="edit-form"><label>{tx("Headline")}<input dir="auto" aria-label={tx("Headline")} value={draft.headline} onChange={event => setDraft({ ...draft, headline: event.target.value })} maxLength={300} /></label><label>{tx("Post text")}<textarea dir="auto" rows={7} aria-label={tx("Post text")} value={draft.body} onChange={event => setDraft({ ...draft, body: event.target.value })} maxLength={12000} /></label><Length content={{ ...draft, hashtags: tags.split(/[\s,]+/).filter(Boolean) }} channel={post.channel ?? undefined} /><label>{tx("Hashtags")}<input dir="auto" aria-label={tx("Hashtags")} value={tags} onChange={event => setTags(event.target.value)} /></label><label>{tx("Image prompt")}<textarea dir="auto" aria-label={tx("Image prompt")} value={draft.imagePrompt} onChange={event => setDraft({ ...draft, imagePrompt: event.target.value })} maxLength={4000} rows={3} /></label><div className="actions"><button onClick={() => void save()} disabled={busy || !draft.headline.trim() || !draft.body.trim() || !draft.imagePrompt.trim()}>{tx("Save changes")}</button><button className="secondary" disabled={busy} onClick={() => setDraft(null)}>{tx("Cancel")}</button></div></div> : <>{post.content && <><h3 dir="auto">{post.content.headline}</h3><AiText text={post.content.body} /><p className="hashtags" dir="auto">{post.content.hashtags.join(" ")}</p><Length content={post.content} channel={post.channel ?? undefined} /></>}<div className="actions"><button className="secondary" disabled={busy || post.status !== "draft_ready"} onClick={() => { setDraft(post.content ? { ...post.content } : null); setTags(post.content?.hashtags.join(" ") ?? ""); }}>{tx("Edit Content")}</button><button className="secondary" disabled={busy || !["draft_ready", "rejected"].includes(post.status)} onClick={() => setConfirming(true)}>{tx("Regenerate")}</button><button className="secondary" disabled={busy || !post.content} onClick={() => void exportPost()}>{tx("Export")}</button></div></>}
      {confirming && <div className="regeneration-form"><label>{tx("What should change?")}<textarea aria-label={tx("Regeneration feedback")} dir="auto" maxLength={4000} rows={3} value={feedback} onChange={event => setFeedback(event.target.value)} placeholder={tx("Tell us what did not work and what you want instead.")} /></label><div className="actions"><button className="accent" disabled={busy || feedback.trim().length < 3} onClick={() => void regenerate()}>{tx("Regenerate with feedback")}</button><button className="secondary" disabled={busy} onClick={() => setConfirming(false)}>{tx("Keep it")}</button></div></div>}
      {rationale && <details className="editor-rationale"><summary>{tx("Main revision rationale")}</summary><AiText text={rationale} /></details>}
      {post.firstDraft && <details className="frozen-draft"><summary>{tx("Initial versus final")}</summary><div className="draft-comparison-grid"><article><span className="eyebrow">V0</span><h4 dir="auto">{post.firstDraft.headline}</h4><AiText text={post.firstDraft.body} /></article><article><span className="eyebrow">{tx("Current content")}</span><AiText text={post.content?.body ?? ""} /></article></div></details>}
    </div><PostPreview business={business ?? { name: tx("Your business") }} content={draft ?? post.content} channel={post.channel} images={images} label={tx("Platform preview")} /></div>
    <div className="review-decision"><div><strong>{tx("Your approval is the next step.")}</strong><p className="muted small">{tx("Approval does not publish. Export for manual publishing, or use an available platform connection.")}</p></div><div className="actions"><button className="secondary danger" disabled={busy || post.status !== "draft_ready"} onClick={() => void review("reject")}>{tx("Reject")}</button><button disabled={busy || post.status !== "draft_ready"} onClick={() => void review("approve")}><Icon name="check" size={14} />{tx("Approve post")}</button>{post.status === "approved" && <button className="accent" disabled={busy} onClick={async () => { if (await run(() => publishingApi.publishPost(post.id))) await onChange(); }}>{tx("Publish")}</button>}</div></div>
    <section className="review-assets"><div className="card-head"><h3>{tx("Media for this post")}</h3>{["draft_ready", "approved"].includes(post.status) && <button className="secondary" disabled={busy || images.length >= 5} onClick={() => void makeImage()}>{busy ? tx("Generating image...") : tx("Generate image")}</button>}</div>{error && <p className="error">{error}</p>}{images.length ? <div className="asset-grid">{images.map(image => <ImageCard key={image.id} img={image} onChange={loadImages} />)}</div> : <p className="muted">{tx("Generate an image when you are ready. No placeholder artwork will be published.")}</p>}</section>
    {post.status === "published" && <section className="card"><h3>{tx("Published")}</h3><p className="muted">{post.externalUrl ? <a href={post.externalUrl} target="_blank" rel="noreferrer">{tx("View on platform")}</a> : tx("Manual publication recorded. Export and publish the content yourself.")}</p>{metrics && !editingMetrics ? <div className="metrics-view"><span>{tx("Reach")} <strong>{metrics.reach.toLocaleString()}</strong></span><span>{tx("Likes")} <strong>{metrics.likes}</strong></span><span>{tx("Comments")} <strong>{metrics.comments}</strong></span><span>{tx("Shares")} <strong>{metrics.shares}</strong></span>{metrics.notes && <span dir="auto">{metrics.notes}</span>}<button className="secondary" onClick={() => setEditingMetrics(true)}>{tx("Edit results")}</button></div> : <MetricsForm key={metrics?.recordedAt ?? "empty"} postId={post.id} initial={metrics} busy={busy} onSaved={async value => { setMetrics(value); setEditingMetrics(false); await onChange(); }} />}</section>}
    {showHistory && <GenerationHistory postId={post.id} />}
  </section>;
}
