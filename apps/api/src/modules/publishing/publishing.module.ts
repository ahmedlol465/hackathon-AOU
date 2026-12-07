import type { AppContext } from "../../http/context.js";
import { mediaSecret, publicImageUrl } from "../../lib/media-signature.js";
import { open } from "../../lib/secret-box.js";
import { createPublishingRepository } from "./publishing.repository.js";
import { createPublishingService } from "./publishing.service.js";
import { createPublishingRouter } from "./publishing.router.js";

type Deps = Pick<AppContext, "store" | "blobs" | "publishers" | "config">;

/**
 * The publishing service as the app uses it: a business that connected its own Facebook page
 * publishes through that page's token, and anything else falls back to the environment adapter
 * (or a manual publish when nothing is configured). Shared by the HTTP module and the sweep.
 */
export function publishingServiceFor({ store, blobs, publishers, config }: Deps) {
  return createPublishingService(createPublishingRepository(store), blobs, publishers, {
    connections: async (channel, businessId) => {
      const row = await store.findBusinessConnection(businessId, channel === "instagram" ? "instagram" : "facebook");
      if (!row) return null;
      return { accessToken: open(row.sealedToken, config.jwtSecret), pageId: row.pageId, igUserId: row.igUserId ?? undefined };
    },
    imageUrl: (id) => publicImageUrl(config.publicMediaBaseUrl, id, mediaSecret(config.jwtSecret)),
  });
}

export function createPublishingModule(context: Deps) {
  return createPublishingRouter(publishingServiceFor(context));
}
