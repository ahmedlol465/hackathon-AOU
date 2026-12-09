import { useCallback, useEffect, useState } from "react";
import type { PostImage } from "@aou/shared";
import { mediaApi } from "./media.api";
import { useI18n } from "../../shared/i18n";
import type { BizData, Page } from "../../shared/model/workspace";
import { useAction } from "../../shared/hooks/useAction";
import { Empty, Icon, Loading } from "../../shared/ui";
import { Locked } from "../../shared/ui/Locked";
import { errorMessage } from "../../shared/api/http";

export function Media({ d, refresh, go }: { d: BizData; refresh: () => Promise<void>; go: (page: Page) => void }) {
  const { tx } = useI18n();
  const [selectedPostId, setSelectedPostId] = useState<string | null>(null), [selectedImageId, setSelectedImageId] = useState<string | null>(null);
  const [images, setImages] = useState<PostImage[]>([]), [urls, setUrls] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true), [failure, setFailure] = useState<string | null>(null), [nonce, setNonce] = useState(0);
  const { busy, error, run } = useAction();
  const eligible = d.posts.filter(post => ["draft_ready", "approved", "published"].includes(post.status));
  const post = eligible.find(item => item.id === selectedPostId) ?? eligible[0];
  const postId = post?.id;
  const reload = useCallback(() => setNonce(value => value + 1), []);
  useEffect(() => {
    const controller = new AbortController(); let active = true;
    setImages([]); setUrls({}); setLoading(true); setFailure(null); setSelectedImageId(null);
    if (!postId) { setLoading(false); return; }
    void mediaApi.images(postId, controller.signal).then(items => { if (active) { setImages(items); setLoading(false); } }, cause => { if (active) { setFailure(errorMessage(cause)); setLoading(false); } });
    return () => { active = false; controller.abort(); };
  }, [postId, nonce]);
  useEffect(() => {
    let active = true; const controller = new AbortController(); const created: string[] = [];
    void Promise.all(images.map(async image => { try { const url = await mediaApi.imageBlobUrl(image.id, controller.signal); if (!active) { URL.revokeObjectURL(url); return null; } created.push(url); return [image.id, url] as const; } catch { return null; } })).then(items => { if (active) setUrls(Object.fromEntries(items.filter((item): item is readonly [string, string] => item !== null))); });
    return () => { active = false; controller.abort(); created.forEach(url => URL.revokeObjectURL(url)); };
  }, [images]);
  if (!d.loaded) return <Loading />;
  if (!post) return d.strategy?.status !== "approved" ? <Locked d={d} need="strategy" title={tx("Media")} go={go} /> : <Empty icon="image" title={tx("No posts ready for images yet")}><p>{tx("Images are generated for posts that are drafted or approved. Create a post in the Content Studio first.")}</p><button onClick={() => go("studio")}>{tx("Go to Content Studio")}</button></Empty>;
  const current = images.find(image => image.id === selectedImageId) ?? images[0];
  const make = async () => { if (await run(() => mediaApi.makeImage(post.id))) reload(); };
  const review = async (id: string, action: "approve" | "reject") => { if (await run(() => mediaApi.reviewImage(id, action))) { reload(); await refresh(); } };
  return <><div className="page-title row"><div><span className="eyebrow overline">Sanad / {tx("Asset collection")}</span><h2>{tx("Media library")}</h2><p className="muted">{tx("A visual home for your actual generated assets.")}</p></div><button className="accent" disabled={busy || post.status === "published" || images.length >= 5} onClick={() => void make()}><Icon name="plus" size={15} />{busy ? tx("Generating image...") : tx("Generate Image")}</button></div>
    {error && <p className="error" role="alert">{error}</p>}{failure && <p className="error" role="alert">{failure}<button className="link" onClick={reload}>{tx("Retry loading")}</button></p>}
    <div className="asset-library"><aside className="asset-inspector"><label>{tx("Post")}<select aria-label={tx("Post")} value={post.id} onChange={event => setSelectedPostId(event.target.value)}>{eligible.map(item => <option key={item.id} value={item.id}>{item.request}</option>)}</select></label><h3 dir="auto">{post.content?.headline}</h3><p className="muted small" dir="auto">{post.request}</p><div className="asset-spec"><span>{tx("Assets")}</span><strong>{images.length}/5</strong></div><p className="methodology-note">{tx("Images use the saved post prompt and brand profile. Only approved images are sent to an available publisher.")}</p>{current && <><h4>{tx("Image prompt")}</h4><p className="muted small" dir="auto">{current.prompt}</p><span className={`badge${current.status === "approved" ? " ok" : ""}`}>{tx(current.status)}</span>{current.status === "draft" && <div className="actions"><button disabled={busy} onClick={() => void review(current.id, "approve")}>{tx("Approve image")}</button><button className="secondary" disabled={busy} onClick={() => void review(current.id, "reject")}>{tx("Reject")}</button></div>}</>}</aside><section className="asset-collection">{loading ? <Loading /> : !images.length ? <div className="asset-empty"><Icon name="image" size={34} /><h2>{tx("Your visual collection starts here.")}</h2><p>{tx("Generate an image from your saved content. Your brand colors and tone are included.")}</p></div> : <><div className="asset-stage">{current && urls[current.id] ? <img src={urls[current.id]} alt={tx("Generated marketing visual")} /> : <div className="placeholder big">{tx("Loading...")}</div>}</div><div className="asset-contact-sheet">{images.map((image, index) => <button className={current?.id === image.id ? "asset-thumb selected" : "asset-thumb"} key={image.id} aria-label={tx("Image {v0}", { v0: index + 1 })} aria-pressed={current?.id === image.id} onClick={() => setSelectedImageId(image.id)}>{urls[image.id] ? <img src={urls[image.id]} alt="" /> : <Icon name="image" />}<span>{String(index + 1).padStart(2, "0")} · {tx(image.status)}</span></button>)}</div></>}</section></div>
  </>;
}
