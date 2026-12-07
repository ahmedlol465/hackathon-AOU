import type { Post } from "@aou/shared";
import { ownedPost } from "../../core/access.js";
import { postAllows } from "@aou/shared";
import { AppError } from "../../core/errors.js";
import { extForMime, type ImageBlobs } from "../../providers/blobs.js";
import { ManualPublisher, MetaPublisher, type Publisher } from "../../providers/publishers.js";
import { buildZip, type ZipEntry } from "../../lib/zip.js";
import type { PublishingRepository } from "./publishing.repository.js";

/** A channel the business connected from inside the app, instead of one configured in the environment. */
export interface ChannelConnection { accessToken: string; pageId?: string; igUserId?: string }
export type ConnectionResolver = (channel: string, businessId: string) => Promise<ChannelConnection | null>;
export interface PublishingOptions {
  /** Looks up the business's own connection; null falls back to the environment-configured adapter. */
  connections?: ConnectionResolver;
  /** Turns an image id into a public URL, which Instagram needs. */
  imageUrl?: (id: string) => string | null;
}

export function createPublishingService(
  repository: PublishingRepository,
  blobs: ImageBlobs,
  publishers: Map<string, Publisher>,
  options: PublishingOptions = {},
) {
  const bytes = async (imageId: string) => (await blobs.get(imageId)) ?? (await repository.getImage(imageId))?.data ?? Buffer.alloc(0);

  /** Delivers one approved post. Shared by the owner action and scheduled publishing. */
  const deliver = async (post: Post) => {
    if (!postAllows(post.status, "publish")) throw new AppError(409, "not_publishable", { status: post.status });
    const strategy = await repository.getStrategy(post.businessId);
    const channel = post.channel ?? strategy?.strategy.channels[0] ?? "";
    const connected = options.connections && (channel === "facebook" || channel === "instagram")
      ? await options.connections(channel, post.businessId)
      : null;
    const publisher = connected
      ? new MetaPublisher(channel === "instagram" ? "instagram" : "facebook", {
        accessToken: connected.accessToken, pageId: connected.pageId, igUserId: connected.igUserId, imageUrl: options.imageUrl,
      })
      : publishers.get(channel) ?? new ManualPublisher(channel);
    const images = [];
    for (const image of (await repository.listImages(post.id)).filter((i) => i.status === "approved")) {
      const data = await bytes(image.id);
      if (data.length) images.push({ id: image.id, data, mime: image.mime });
    }
    try {
      const result = await publisher.publish({ content: post.content!, channel, images });
      const publishedAt = new Date().toISOString();
      await repository.updatePost(post.id, { status: "published", publishedAt, externalUrl: result.externalUrl, error: null });
      return { ...post, status: "published", publishedAt, externalUrl: result.externalUrl, error: null };
    } catch (e) {
      const message = (e as Error).message.slice(0, 300);
      await repository.updatePost(post.id, { error: message });
      throw new AppError(502, "publish_failed", { message });
    }
  };

  return {
    async publish(ownerId: string, postId: string) {
      return deliver(await ownedPost(repository, ownerId, postId));
    },
    /** Scheduled publishing runs without a user, so it loads the post directly. */
    async publishScheduled(postId: string) {
      const post = await repository.getPost(postId);
      if (!post) throw new AppError(404, "not_found");
      return deliver(post);
    },
    async export(ownerId: string, postId: string) {
      const post = await ownedPost(repository, ownerId, postId);
      if (!post.content) throw new AppError(409, "post_not_ready", { status: post.status });
      const entries: ZipEntry[] = [
        { name: "caption.txt", data: Buffer.from(`${post.content.headline}\n\n${post.content.body}\n`) },
        { name: "hashtags.txt", data: Buffer.from(`${post.content.hashtags.join(" ")}\n`) },
        { name: "image-prompt.txt", data: Buffer.from(`${post.content.imagePrompt}\n`) },
        { name: "meta.json", data: Buffer.from(JSON.stringify({ id: post.id, businessId: post.businessId, request: post.request, channel: post.channel, status: post.status }, null, 2)) },
      ];
      const images = await repository.listImages(postId);
      for (let i = 0; i < images.length; i++) {
        const image = images[i]!; const data = await bytes(image.id);
        if (data.length) entries.push({ name: `image-${i + 1}-${image.status}${extForMime(image.mime)}`, data });
      }
      return { filename: `post-${postId}.zip`, data: buildZip(entries) };
    },
  };
}
export type PublishingService = ReturnType<typeof createPublishingService>;
