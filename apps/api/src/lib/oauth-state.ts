import { createHmac, timingSafeEqual } from "node:crypto";

/** How long a sign-in round trip may take before its state is refused. */
export const OAUTH_STATE_TTL_MS = 10 * 60_000;

const sign = (payload: string, secret: string) => createHmac("sha256", secret).update(`oauth:${payload}`).digest("base64url");

/**
 * The `state` parameter of an OAuth redirect.
 *
 * It carries which user started the flow, and is signed so the callback cannot be pointed at
 * somebody else's account. It also expires, so a stolen callback URL goes stale.
 */
export function createOAuthState(userId: string, secret: string, now: number = Date.now()): string {
  const payload = `${userId}.${now}`;
  return `${Buffer.from(payload).toString("base64url")}.${sign(payload, secret)}`;
}

export function readOAuthState(state: string, secret: string, now: number = Date.now(), ttlMs: number = OAUTH_STATE_TTL_MS): string | null {
  const [encoded, signature] = state.split(".");
  if (!encoded || !signature) return null;
  const payload = Buffer.from(encoded, "base64url").toString("utf8");
  const expected = Buffer.from(sign(payload, secret));
  const given = Buffer.from(signature);
  if (expected.length !== given.length || !timingSafeEqual(expected, given)) return null;
  const [userId, issuedAt] = payload.split(".");
  if (!userId || !issuedAt) return null;
  const age = now - Number(issuedAt);
  return Number.isFinite(age) && age >= 0 && age <= ttlMs ? userId : null;
}
