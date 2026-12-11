import { getToken } from "../auth/session";
import { getLocale, translate } from "../i18n";

export class ApiError extends Error {
  constructor(public status: number, public code: string) { super(code); }
}

const MESSAGES: Record<string, string> = {
  internal_error: "Something went wrong. Please try again.",
  email_taken: "That email is already registered.",
  invalid_credentials: "Wrong email or password.",
  invalid_input: "Please check the fields and try again.",
  llm_not_configured: "The AI service is not configured yet. Please contact your administrator.",
  llm_failed: "The AI model did not answer. Try again in a moment.",
  image_failed: "Image generation failed. Try again later.",
  image_not_configured: "Image generation is not set up on this server yet. An administrator needs to add the image service credentials.",
  image_auth_failed: "The image service rejected our credentials. An administrator needs to check the image service key.",
  image_quota_exceeded: "The image service's daily limit is used up. Try again tomorrow.",
  image_model_unavailable: "The image model is not available on this account right now.",
  interview_required: "Finish the interview first.",
  strategy_not_approved: "Approve the strategy first.",
  strategy_approved: "The strategy is already approved.",
  calendar_approved: "The calendar is already approved.",
  entry_approved: "Approved entries can't be edited.",
  unknown_channel: "That channel is not in your strategy.",
  unknown_pillar: "That pillar is not in your strategy.",
  image_limit: "Maximum of 5 images per post.",
  post_not_ready: "The post draft is not ready yet.",
  not_reviewable: "The post is not ready for review yet.",
  unauthorized: "Please sign in again.",
  too_many_attempts: "Too many attempts. Wait a few minutes and try again.",
  invalid_token: "This link is invalid or has expired. Request a new one.",
  already_verified: "This email is already confirmed.",
};
export const errorMessage = (e: unknown) => translate(e instanceof ApiError ? MESSAGES[e.code] ?? `Something went wrong (${e.code}). Please try again.` : "Network error. Is the API running?");
export function generationErrorMessage(error: string | null) {
  if (/Invalid agent output|writer failed|JSON|Zod/i.test(error ?? "")) return translate("The AI response could not be read. Your progress is saved; try this step again.");
  if (/\b429\b|rate limit|limiting requests/i.test(error ?? "")) return translate("The AI provider is limiting requests right now, so this attempt stopped. Nothing is lost; try again in a few minutes.");
  if (/timeout|fetch|network/i.test(error ?? "")) return translate("The AI service is temporarily busy. Please try again shortly.");
  if (/not set|not configured/i.test(error ?? "")) return translate("The AI service is not configured yet. Please contact your administrator.");
  return translate("We could not complete this attempt. Your progress is saved; please try again.");
}

/**
 * Reads the app asks for again as soon as you move between screens.
 *
 * Only the shape of the address decides, and only for a GET with no abort signal: a screen that
 * polls (generation progress, the post list while a draft is being written) is never listed here,
 * so it keeps seeing the server every time. A mutation anywhere drops what is held, and a rejected
 * token drops it too, because the answers belonged to that session.
 */
const REUSABLE: RegExp[] = [
  /^\/auth\/me$/,
  /^\/businesses$/,
  /^\/businesses\/[^/]+\/(profile|graph|strategy|calendar|insights|integrations)$/,
];
const REUSE_MS = 15_000;
const held = new Map<string, { at: number; value: unknown }>();
const inFlight = new Map<string, Promise<unknown>>();

/** Forget what the app is holding; the next read asks the server again. */
export function forgetHeld() { held.clear(); inFlight.clear(); }

export async function raw(method: string, path: string, body?: unknown, signal?: AbortSignal): Promise<Response> {
  const token = getToken();
  const res = await fetch(`/api${path}`, {
    method,
    signal,
    headers: { "accept-language": getLocale(), ...(body !== undefined ? { "content-type": "application/json" } : {}), ...(token ? { authorization: `Bearer ${token}` } : {}) },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });
  if (!res.ok) {
    if (res.status === 401) forgetHeld();
    const j = (await res.json().catch(() => ({}))) as { error?: string };
    throw new ApiError(res.status, j.error ?? "error");
  }
  // A write changes what this person reads next, so nothing held for them can be served again.
  if (method !== "GET") forgetHeld();
  return res;
}
export async function json<T,>(method: string, path: string, body?: unknown, signal?: AbortSignal): Promise<T> {
  const reusable = method === "GET" && !signal && body === undefined && REUSABLE.some((pattern) => pattern.test(path));
  if (reusable) {
    const hit = held.get(path);
    if (hit && Date.now() - hit.at < REUSE_MS) return hit.value as T;
    const running = inFlight.get(path);
    if (running) return running as Promise<T>;
  }
  const pending = raw(method, path, body, signal).then((res) => res.json() as Promise<T>);
  if (!reusable) return pending;
  inFlight.set(path, pending);
  try {
    const value = await pending;
    held.set(path, { at: Date.now(), value });
    return value;
  } finally {
    inFlight.delete(path);
  }
}
