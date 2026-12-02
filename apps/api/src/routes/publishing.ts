import type { Express } from "express";
import { extForMime } from "../media.js";
import { ManualPublisher } from "../publishers.js";
import { buildZip, type ZipEntry } from "../lib/zip.js";
import type { AppContext } from "../http/context.js";
import type { Http } from "../http/helpers.js";
import type { AuthedRequest } from "../http/helpers.js";

export function publishingRoutes(app: Express, ctx: AppContext, h: Http) {
  const { store, blobs, publishers } = ctx;
  const { requireAuth, ownPost } = h;
  // Publish an approved post: platform adapter when the channel is configured, manual mark otherwise.
  app.post("/posts/:pid/publish", requireAuth, async (req: AuthedRequest, res) => {
    const p = await ownPost(req, res); if (!p) return;
    if (p.status !== "approved") return void res.status(409).json({ error: "not_publishable", status: p.status });
    const st = await store.getStrategy(p.businessId);
    const channel = p.channel ?? st?.strategy.channels[0] ?? "";
    const publisher = publishers.get(channel) ?? new ManualPublisher(channel);
    const approved = (await store.listImages(p.id)).filter((i) => i.status === "approved");
    const imgs = [];
    for (const i of approved) {
      const x = await store.getImage(i.id);
      const data = (await blobs.get(i.id)) ?? x?.data ?? Buffer.alloc(0);
      if (data.length) imgs.push({ data, mime: i.mime });
    }
    try {
      const result = await publisher.publish({ content: p.content!, channel, images: imgs });
      const publishedAt = new Date().toISOString();
      await store.updatePost(p.id, { status: "published", publishedAt, externalUrl: result.externalUrl, error: null });
      res.json({ ...p, status: "published", publishedAt, externalUrl: result.externalUrl, error: null });
    } catch (e) {
      const message = (e as Error).message.slice(0, 300);
      await store.updatePost(p.id, { error: message });
      res.status(502).json({ error: "publish_failed", message });
    }
  });

  // Publish-ready bundle: caption, hashtags, image prompt, metadata and the images as a zip.
  app.get("/posts/:pid/export", requireAuth, async (req: AuthedRequest, res) => {
    const p = await ownPost(req, res); if (!p) return;
    if (!p.content) return void res.status(409).json({ error: "post_not_ready", status: p.status });
    const entries: ZipEntry[] = [
      { name: "caption.txt", data: Buffer.from(`${p.content.headline}\n\n${p.content.body}\n`) },
      { name: "hashtags.txt", data: Buffer.from(`${p.content.hashtags.join(" ")}\n`) },
      { name: "image-prompt.txt", data: Buffer.from(`${p.content.imagePrompt}\n`) },
      { name: "meta.json", data: Buffer.from(JSON.stringify({ id: p.id, businessId: p.businessId, request: p.request, channel: p.channel, status: p.status }, null, 2)) },
    ];
    const imgs = await store.listImages(p.id);
    for (let i = 0; i < imgs.length; i++) {
      const img = imgs[i]!;
      const x = await store.getImage(img.id);
      const data = (await blobs.get(img.id)) ?? x?.data ?? Buffer.alloc(0);
      if (data.length) entries.push({ name: `image-${i + 1}-${img.status}${extForMime(img.mime)}`, data });
    }
    res.type("application/zip")
      .set("content-disposition", `attachment; filename="post-${p.id}.zip"`)
      .send(buildZip(entries));
  });
}
