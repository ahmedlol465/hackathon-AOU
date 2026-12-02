import { useEffect, useState } from "react";
import type { PostImage } from "@aou/shared";
import { api } from "../../api";
import { useAction } from "../../hooks";
import { Icon } from "../../ui";

export function ImageCard({ img, onChange }: { img: PostImage; onChange: () => void }) {
  const [url, setUrl] = useState<string | null>(null);
  const { busy, error, run } = useAction();
  useEffect(() => { let u: string | null = null; void api.imageBlobUrl(img.id).then((x) => { u = x; setUrl(x); }, () => undefined); return () => { if (u) URL.revokeObjectURL(u); }; }, [img.id]);
  const review = async (a: "approve" | "reject") => { if (await run(() => api.reviewImage(img.id, a))) onChange(); };
  return (
    <figure className="image">
      {url ? <img src={url} alt="Generated marketing visual" /> : <div className="placeholder"><Icon name="image" size={28} /></div>}
      <figcaption>
        <span className={img.status === "approved" ? "badge ok" : "badge"}>{img.status}</span>
        {img.status === "draft" && (<> <button onClick={() => review("approve")} disabled={busy}>Approve image</button> <button className="secondary" onClick={() => review("reject")} disabled={busy}>Reject</button></>)}
        {error && <span role="alert" className="error"> {error}</span>}
      </figcaption>
    </figure>
  );
}
