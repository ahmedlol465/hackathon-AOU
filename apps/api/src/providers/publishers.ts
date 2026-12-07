import type { PostContent } from "@aou/shared";

export interface PublishInput {
  content: PostContent;
  channel: string;
  /** Approved images only; empty when the post has none approved. */
  images: { id: string; data: Buffer; mime: string }[];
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
 * Instagram: the two-step container flow. Meta fetches the picture itself, so each image is
 * passed as a signed public URL built by `imageUrl` (PUBLIC_MEDIA_BASE_URL + this API's
 * /public/images route). Without that base URL Instagram errors instead of half-working.
 * Live calls are UNVERIFIED in this environment: request shapes are unit-tested with an injected fetch.
 */
export class MetaPublisher implements Publisher {
  constructor(
    readonly channel: "facebook" | "instagram",
    private cfg: { accessToken: string; pageId?: string; igUserId?: string; imageUrl?: (id: string) => string | null },
    private fetchFn: typeof fetch = fetch,
    private apiBase = "https://graph.facebook.com/v21.0",
  ) {}
  private async call(path: string, init: RequestInit): Promise<{ id?: string; post_id?: string; permalink?: string }> {
    const res = await this.fetchFn(`${this.apiBase}${path}`, init);
    const body = (await res.json().catch(() => ({}))) as { id?: string; post_id?: string; permalink?: string; error?: { message?: string } };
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
    // instagram: create a media container from a public image URL, then publish the container.
    if (!this.cfg.igUserId) throw new Error("META_IG_USER_ID not set");
    const image = input.images[0];
    if (!image) throw new Error("instagram posts require an approved image");
    if (!this.cfg.imageUrl) throw new Error("PUBLIC_MEDIA_BASE_URL not set: instagram needs a public image URL");
    const imageUrl = this.cfg.imageUrl(image.id);
    if (!imageUrl) throw new Error("PUBLIC_MEDIA_BASE_URL not set: instagram needs a public image URL");
    const auth = `access_token=${encodeURIComponent(this.cfg.accessToken)}`;
    const json = { "content-type": "application/json" };
    const container = await this.call(`/${this.cfg.igUserId}/media?${auth}`, {
      method: "POST", headers: json, body: JSON.stringify({ image_url: imageUrl, caption: caption(input.content) }),
    });
    if (!container.id) throw new Error("instagram did not return a media container");
    const published = await this.call(`/${this.cfg.igUserId}/media_publish?${auth}`, {
      method: "POST", headers: json, body: JSON.stringify({ creation_id: container.id }),
    });
    if (!published.id) throw new Error("instagram did not return a published media id");
    // The permalink is a second read; the post is already live, so a failure here only costs the link.
    const permalink = await this.call(`/${published.id}?fields=permalink&${auth}`, { method: "GET" })
      .then((r) => r.permalink).catch(() => undefined);
    return { externalUrl: permalink ?? null };
  }
}

/**
 * Publishers per channel from env. Channels without config fall back to ManualPublisher at publish time.
 * `imageUrl` turns an image id into a signed public URL; Instagram cannot publish without it.
 */
export function publishersFromEnv(env: NodeJS.ProcessEnv = process.env, imageUrl?: (id: string) => string | null): Map<string, Publisher> {
  const out = new Map<string, Publisher>();
  const token = env.META_ACCESS_TOKEN;
  if (token && env.META_PAGE_ID) out.set("facebook", new MetaPublisher("facebook", { accessToken: token, pageId: env.META_PAGE_ID }));
  if (token && env.META_IG_USER_ID) out.set("instagram", new MetaPublisher("instagram", { accessToken: token, igUserId: env.META_IG_USER_ID, imageUrl }));
  return out;
}
