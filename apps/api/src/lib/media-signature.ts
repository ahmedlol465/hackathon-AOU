import { createHmac, timingSafeEqual } from "node:crypto";

/**
 * Signature for public media links.
 *
 * Images normally sit behind the owner's token. Instagram is different: Meta fetches the
 * picture itself, so the URL has to work without a login. The signature makes the link
 * unguessable without making the whole image store public - only a caller holding the
 * signing secret (this process) can mint one.
 */
/** The media secret is derived from the JWT secret so the two are never the same key. */
export const mediaSecret = (jwtSecret: string) => createHmac("sha256", jwtSecret).update("public-media-links").digest("hex");

const digest = (id: string, secret: string) => createHmac("sha256", secret).update(`media:${id}`).digest("base64url").slice(0, 32);

export function imageSignature(id: string, secret: string): string {
  return digest(id, secret);
}

export function verifyImageSignature(id: string, signature: string, secret: string): boolean {
  const expected = Buffer.from(digest(id, secret));
  const given = Buffer.from(signature);
  return expected.length === given.length && timingSafeEqual(expected, given);
}

/** Absolute public URL for one image, or null when no public base URL is configured. */
export function publicImageUrl(base: string | undefined, id: string, secret: string): string | null {
  if (!base) return null;
  return `${base.replace(/\/+$/, "")}/public/images/${encodeURIComponent(id)}?sig=${imageSignature(id, secret)}`;
}
