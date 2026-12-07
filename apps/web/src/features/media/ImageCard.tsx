import { useI18n } from "../../shared/i18n";
import { mediaApi } from "./media.api";
import { useEffect, useState } from "react";
import type { PostImage } from "@aou/shared";

import { useAction } from "../../shared/hooks/useAction";
import { Icon } from "../../shared/ui";

export function ImageCard({ img, onChange }: { img: PostImage; onChange: () => void }) {
  const { tx } = useI18n();
  const [url, setUrl] = useState<string | null>(null);
  const { busy, error, run } = useAction();
  useEffect(() => { let active = true; let u: string | null = null; setUrl(null); void mediaApi.imageBlobUrl(img.id).then(x => { if (active) { u = x; setUrl(x); } else URL.revokeObjectURL(x); }, () => undefined); return () => { active = false; if (u) URL.revokeObjectURL(u); }; }, [img.id]);
  const review = async (a: "approve" | "reject") => { if (await run(() => mediaApi.reviewImage(img.id, a))) onChange(); };
  return (
    <figure className="image">
      {url ? <img src={url} alt={tx("Generated marketing visual")} /> : <div className="placeholder"><Icon name="image" size={28} /></div>}
      <figcaption>
        <span className={img.status === "approved" ? "badge ok" : "badge"}>{tx(img.status)}</span>
        {img.status === "draft" && (<> <button onClick={() => review("approve")} disabled={busy}>{tx("Approve image")}</button> <button className="secondary" onClick={() => review("reject")} disabled={busy}>{tx("Reject")}</button></>)}
        {error && <span role="alert" className="error"> {error}</span>}
      </figcaption>
    </figure>
  );
}
