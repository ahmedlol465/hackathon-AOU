import { getToken } from "../auth/session";

export class ApiError extends Error {
  constructor(public status: number, public code: string) { super(code); }
}

const MESSAGES: Record<string, string> = {
  internal_error: "Something went wrong. Please try again.",
  email_taken: "That email is already registered.",
  invalid_credentials: "Wrong email or password.",
  invalid_input: "Please check the fields and try again.",
  llm_not_configured: "The AI is not set up: the server has no LLM_API_KEY. Add your key to .env, load it and restart the API (see docs/DEPLOY.md), or use npm run demo:api for a no-key demo.",
  llm_failed: "The AI model did not answer. Try again in a moment.",
  image_failed: "Image generation failed. Try again later.",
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
export const errorMessage = (e: unknown) =>
  e instanceof ApiError ? MESSAGES[e.code] ?? `Something went wrong (${e.code}).` : "Network error. Is the API running?";

export async function raw(method: string, path: string, body?: unknown): Promise<Response> {
  const token = getToken();
  const res = await fetch(`/api${path}`, {
    method,
    headers: { ...(body !== undefined ? { "content-type": "application/json" } : {}), ...(token ? { authorization: `Bearer ${token}` } : {}) },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });
  if (!res.ok) {
    const j = (await res.json().catch(() => ({}))) as { error?: string };
    throw new ApiError(res.status, j.error ?? "error");
  }
  return res;
}
export const json = async <T,>(method: string, path: string, body?: unknown) => (await raw(method, path, body)).json() as Promise<T>;
