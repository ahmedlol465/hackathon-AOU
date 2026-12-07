import { isUuid } from "../../core/access.js";
import { AppError } from "../../core/errors.js";
import { verifyImageSignature } from "../../lib/media-signature.js";
import type { ImageBlobs } from "../../providers/blobs.js";
import type { PublicMediaRepository } from "./public-media.repository.js";

/**
 * Serves one approved image to a caller without a token, guarded by a signed URL.
 * Only approved images are reachable: a draft is the owner's private material, and a
 * published post's image is the only thing a platform ever needs.
 */
export function createPublicMediaService(repository: PublicMediaRepository, blobs: ImageBlobs, secret: string) {
  const notFound = () => new AppError(404, "not_found");
  return {
    async bytes(imageId: string, signature: string) {
      if (!isUuid(imageId) || !signature || !verifyImageSignature(imageId, signature, secret)) throw notFound();
      const stored = await repository.getImage(imageId);
      if (!stored || stored.image.status !== "approved") throw notFound();
      const data = (await blobs.get(imageId)) ?? stored.data;
      if (!data.length) throw notFound();
      return { data, mime: stored.image.mime };
    },
  };
}
export type PublicMediaService = ReturnType<typeof createPublicMediaService>;
