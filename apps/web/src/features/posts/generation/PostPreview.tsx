import { useEffect, useState } from "react";
import type { Business, PostContent, PostImage } from "@aou/shared";
import { mediaApi } from "../../media/media.api";
import { useI18n } from "../../../shared/i18n";
import { AiText } from "../../../shared/ui/AiText";
import { Icon } from "../../../shared/ui";

export function PostPreview({ content, business, channel, images = [], label }: { content: PostContent | null; business: Pick<Business, "name">; channel: string | null; images?: PostImage[]; label?: string }) {
  const { tx } = useI18n();
  const [url, setUrl] = useState<string | null>(null);
  const imageId = (images.find(image => image.status === "approved") ?? images.find(image => image.status !== "rejected"))?.id;
  useEffect(() => { let active = true, made: string | null = null; setUrl(null); if (imageId) void mediaApi.imageBlobUrl(imageId).then(value => { if (active) { made = value; setUrl(value); } else URL.revokeObjectURL(value); }, () => undefined); return () => { active = false; if (made) URL.revokeObjectURL(made); }; }, [imageId]);
  return <div className="preview-canvas"><div className="preview-caption"><span className="eyebrow">{label ?? tx("Content preview")}</span><span className="badge">{channel ? tx(channel) : tx("Post")}</span></div><article className={`platform-preview ${channel ?? "generic"}`} aria-label={tx("Post preview")}><header><span className="preview-avatar">{business.name.slice(0, 1)}</span><div><strong dir="auto">{business.name}</strong><small>{tx("Preview · not published")}</small></div><span className="preview-menu" aria-hidden="true">···</span></header>{url ? <img className="preview-image" src={url} alt={tx("Generated marketing visual")} /> : <div className="preview-media-placeholder"><Icon name="image" size={24} /><span>{tx("No media attached")}</span></div>}{content ? <div className="preview-copy"><h3 dir="auto">{content.headline}</h3><AiText text={content.body} />{content.hashtags.length > 0 && <p className="hashtags" dir="auto">{content.hashtags.join(" ")}</p>}</div> : <div className="preview-empty"><h3>{tx("Your idea is taking shape.")}</h3><p>{tx("The first saved draft will appear here. You can explore the research as it arrives.")}</p></div>}</article><p className="muted small">{tx("Layout preview. Appearance may differ on the platform.")}</p></div>;
}
