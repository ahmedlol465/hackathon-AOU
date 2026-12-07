import { mediaApi } from "./media.api";
import { useEffect, useState } from "react";
import type { PostImage } from "@aou/shared";

import { useAction } from "../../shared/hooks/useAction";
import { Icon } from "../../shared/ui";
import { t } from "../../shared/i18n";

export function ImageCard({ img, onChange }: { img: PostImage; onChange: () => void }) {
  const [url, setUrl] = useState<string | null>(null);
  const { busy, error, run } = useAction();
  useEffect(() => { let u: string | null = null; void mediaApi.imageBlobUrl(img.id).then((x) => { u = x; setUrl(x); }, () => undefined); return () => { if (u) URL.revokeObjectURL(u); }; }, [img.id]);
  const review = async (a: "approve" | "reject") => { if (await run(() => mediaApi.reviewImage(img.id, a))) onChange(); };
  return (
    <figure className="image">
      {url ? <img src={url} alt={t("Generated marketing visual")} /> : <div className="placeholder"><Icon name="image" size={28} /></div>}
      <figcaption>
        <span className={img.status === "approved" ? "badge ok" : "badge"}>{t(img.status)}</span>
        {img.status === "draft" && (<> <button onClick={() => review("approve")} disabled={busy}>{t("Approve image")}</button> <button className="secondary" onClick={() => review("reject")} disabled={busy}>{t("Reject")}</button></>)}
        {error && <span role="alert" className="error"> {error}</span>}
      </figcaption>
    </figure>
  );
}
