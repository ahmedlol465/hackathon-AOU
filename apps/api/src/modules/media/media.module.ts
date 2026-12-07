import type { AppContext } from "../../http/context.js";
import { createMediaRepository } from "./media.repository.js";
import { createMediaService } from "./media.service.js";
import { createMediaRouter } from "./media.router.js";
import { createPublicMediaRepository } from "./public-media.repository.js";
import { createPublicMediaService } from "./public-media.service.js";
import { createPublicMediaRouter } from "./public-media.router.js";
import { mediaSecret } from "../../lib/media-signature.js";

export function createMediaModule({ store, images, blobs }: Pick<AppContext, "store" | "images" | "blobs">) {
  return createMediaRouter(createMediaService(createMediaRepository(store), images, blobs));
}

/** Signed public image links, for platforms that fetch the picture themselves. */
export function createPublicMediaModule({ store, blobs, config }: Pick<AppContext, "store" | "blobs" | "config">) {
  return createPublicMediaRouter(createPublicMediaService(createPublicMediaRepository(store), blobs, mediaSecret(config.jwtSecret)));
}
