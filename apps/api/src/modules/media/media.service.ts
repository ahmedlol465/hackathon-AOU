import { ownedImage, ownedPost } from "../../core/access.js";
import { postAllows } from "@aou/shared";
import { AppError } from "../../core/errors.js";
import { brandImagePrompt, ImageProviderError, type ImageFailureCode, type ImageProvider } from "../../providers/images.js";
import { extForMime, type ImageBlobs } from "../../providers/blobs.js";
import { compressImage } from "../../lib/image-compress.js";
import type { MediaRepository } from "./media.repository.js";
const IMAGE_ERRORS: Record<ImageFailureCode, [number, string]> = {
  not_configured: [503, "image_not_configured"],
  auth: [502, "image_auth_failed"],
  quota: [503, "image_quota_exceeded"],
  model: [502, "image_model_unavailable"],
  timeout: [502, "image_failed"],
  provider: [502, "image_failed"],
};

/** The cause decides the code, so the screen can say what is actually wrong instead of "try again". */
function imageError(e: unknown): AppError {
  const code: ImageFailureCode = e instanceof ImageProviderError ? e.code : "provider";
  const [status, error] = IMAGE_ERRORS[code];
  return new AppError(status, error);
}

export function createMediaService(repository: MediaRepository, images: ImageProvider, blobs: ImageBlobs) {
  return {
    async generate(ownerId: string, postId: string) {
      const post = await ownedPost(repository, ownerId, postId);
      if (!postAllows(post.status, "generate_image") || !post.content) throw new AppError(409, "post_not_ready");
      const profile = await repository.getProfile(post.businessId);
      if (!profile) throw new AppError(409, "interview_required");
      if ((await repository.listImages(postId)).length >= 5) throw new AppError(409, "image_limit");
      const prompt = brandImagePrompt(post.content.imagePrompt, profile);
      try {
        const generated = await images.generate(prompt);
        const stored = await compressImage(generated.data, generated.mime);
        const image = await repository.createImage(postId, prompt, stored.mime, blobs.keepDbCopy ? stored.data : Buffer.alloc(0));
        if (!blobs.keepDbCopy) {
          try { await blobs.put(image.id, stored.data, extForMime(stored.mime)); }
          catch { await repository.updateImageData(image.id, stored.data); }
        }
        return image;
      } catch (e) { console.error(`Image generation failed (${e instanceof ImageProviderError ? e.code : "unknown"})`, (e as Error).message); throw imageError(e); }
    },
    async list(ownerId: string, postId: string) {
      await ownedPost(repository, ownerId, postId);
      return repository.listImages(postId);
    },
    async bytes(ownerId: string, imageId: string) {
      const stored = await ownedImage(repository, ownerId, imageId);
      const data = (await blobs.get(imageId)) ?? stored.data;
      if (!data.length) throw new AppError(404, "image_data_missing");
      return { data, mime: stored.image.mime };
    },
    async review(ownerId: string, imageId: string, status: "approved" | "rejected") {
      const stored = await ownedImage(repository, ownerId, imageId);
      if (stored.image.status !== "draft") throw new AppError(409, "not_reviewable");
      await repository.setImageStatus(imageId, status);
      return { ...stored.image, status };
    },
  };
}
export type MediaService = ReturnType<typeof createMediaService>;
