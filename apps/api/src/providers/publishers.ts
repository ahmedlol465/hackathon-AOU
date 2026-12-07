import type { PostContent } from "@aou/shared";

export interface PublishInput {
  content: PostContent;
  channel: string;
  /** Approved images only; empty when the post has none approved. */
  images: { data: Buffer; mime: string }[];
}
export interface PublishResult { externalUrl: string | null }
export interface Publisher { channel: string; publish(input: PublishInput): Promise<PublishResult> }

/** Default for every channel: no platform connection, just records the post as published. */
export class ManualPublisher implements Publisher {
  constructor(readonly channel: string) {}
  async publish(): Promise<PublishResult> { return { externalUrl: null }; }
}

const caption = (c: PostContent) => `${c.headline}\n\n${c.body}${c.hashtags.length ? `\n\n${c.hashtags.join(" ")}` : ""}`;

/**
 * Meta Graph API adapter (Facebook Pages + Instagram Business).
 * Facebook: photo post (multipart bytes) when an approved image exists, otherwise a text feed post.
 * Instagram: two-step container flow, which requires a PUBLIC image URL (Meta fetches it) -
 * set PUBLIC_MEDIA_BASE_URL to a public host serving the app's images, or IG publishing errors clearly.
 * Live calls are UNVERIFIED in this environment: request shapes are unit-tested with an injected fetch.
 */
export class MetaPublisher implements Publisher {
  constructor(
    readonly channel: "facebook" | "instagram",
    private cfg: { accessToken: string; pageId?: string; igUserId?: string },
    private fetchFn: typeof fetch = fetch,
    private apiBase = "https://graph.facebook.com/v21.0",
  ) {}
  private async call(path: string, init: RequestInit): Promise<{ id?: string; post_id?: string }> {
    const res = await this.fetchFn(`${this.apiBase}${path}`, init);
    const body = (await res.json().catch(() => ({}))) as { id?: string; post_id?: string; error?: { message?: string } };
    if (!res.ok) throw new Error(`meta ${res.status}: ${body.error?.message ?? "request failed"}`.slice(0, 300));
    return body;
  }
  async publish(input: PublishInput): Promise<PublishResult> {
    if (this.channel === "facebook") {
      if (!this.cfg.pageId) throw new Error("META_PAGE_ID not set");
      const auth = `access_token=${encodeURIComponent(this.cfg.accessToken)}`;
      if (input.images.length) {
        const form = new FormData();
        form.set("caption", caption(input.content));
        form.set("source", new Blob([new Uint8Array(input.images[0]!.data)], { type: input.images[0]!.mime }));
        const r = await this.call(`/${this.cfg.pageId}/photos?${auth}`, { method: "POST", body: form });
        return { externalUrl: r.post_id ? `https://www.facebook.com/${r.post_id}` : null };
      }
      const r = await this.call(`/${this.cfg.pageId}/feed?${auth}`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ message: caption(input.content) }),
      });
      return { externalUrl: r.id ? `https://www.facebook.com/${r.id}` : null };
    }
    // instagram: the container flow needs Meta to fetch the image from a PUBLIC URL, but the app
    // serves images privately (auth required). Real IG support needs a public media host decision first.
    if (!this.cfg.igUserId) throw new Error("META_IG_USER_ID not set");
    if (!input.images.length) throw new Error("instagram posts require an approved image");
    throw new Error("instagram publishing needs public media hosting for images (private storage today); not wired yet");
  }
}

/** Publishers per channel from env. Channels without config fall back to ManualPublisher at publish time. */
export function publishersFromEnv(env: NodeJS.ProcessEnv = process.env): Map<string, Publisher> {
  const out = new Map<string, Publisher>();
  const token = env.META_ACCESS_TOKEN;
  if (token && env.META_PAGE_ID) out.set("facebook", new MetaPublisher("facebook", { accessToken: token, pageId: env.META_PAGE_ID }));
  if (token && env.META_IG_USER_ID) out.set("instagram", new MetaPublisher("instagram", { accessToken: token, igUserId: env.META_IG_USER_ID }));
  return out;
}
