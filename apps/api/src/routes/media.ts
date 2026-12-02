import type { Express } from "express";
import { brandImagePrompt } from "../images.js";
import { extForMime } from "../media.js";
import type { AppContext } from "../http/context.js";
import type { Http } from "../http/helpers.js";
import type { AuthedRequest } from "../http/helpers.js";

export function mediaRoutes(app: Express, ctx: AppContext, h: Http) {
  const { store, images, blobs } = ctx;
  const { requireAuth, ownPost, ownImage } = h;
  app.post("/posts/:pid/images", requireAuth, async (req: AuthedRequest, res) => {
    const p = await ownPost(req, res); if (!p) return;
    if (p.status !== "draft_ready" || !p.content) return void res.status(409).json({ error: "post_not_ready" });
    const profile = await store.getProfile(p.businessId);
    if (!profile) return void res.status(409).json({ error: "interview_required" });
    if ((await store.listImages(p.id)).length >= 5) return void res.status(409).json({ error: "image_limit" });
    const prompt = brandImagePrompt(p.content.imagePrompt, profile);
    try {
      const g = await images.generate(prompt);
      const img = await store.createImage(p.id, prompt, g.mime, blobs.keepDbCopy ? g.data : Buffer.alloc(0));
      if (!blobs.keepDbCopy) {
        try {
          await blobs.put(img.id, g.data, extForMime(g.mime));
        } catch {
          // blob write failed: fall back to keeping the bytes in the DB row
          await store.updateImageData(img.id, g.data);
        }
      }
      res.status(201).json(img);
    } catch (e) {
      console.error("image error", (e as Error).message);
      res.status(502).json({ error: "image_failed" });
    }
  });
  app.get("/posts/:pid/images", requireAuth, async (req: AuthedRequest, res) => {
    const p = await ownPost(req, res); if (p) res.json(await store.listImages(p.id));
  });

  app.get("/images/:iid", requireAuth, async (req: AuthedRequest, res) => {
    const x = await ownImage(req, res); if (!x) return;
    const data = (await blobs.get(x.image.id)) ?? x.data;
    if (!data.length) return void res.status(404).json({ error: "image_data_missing" });
    res.type(x.image.mime).send(data);
  });

  for (const [path, status] of [["approve", "approved"], ["reject", "rejected"]] as const) {
    app.post(`/images/:iid/${path}`, requireAuth, async (req: AuthedRequest, res) => {
      const x = await ownImage(req, res); if (!x) return;
      if (x.image.status !== "draft") return void res.status(409).json({ error: "not_reviewable" });
      await store.setImageStatus(x.image.id, status);
      res.json({ ...x.image, status });
    });
  }
}
