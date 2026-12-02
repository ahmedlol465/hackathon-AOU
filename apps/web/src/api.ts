import type { Business, BusinessGraph, BusinessInput, BrandProfile, CalendarEntry, Post, PostContent, PostImage, PostMetrics, PostMetricsInput, StoredStrategy } from "@aou/shared";

const TOKEN_KEY = "aou_token";
export const getToken = () => localStorage.getItem(TOKEN_KEY);
export const setToken = (t: string | null) => (t ? localStorage.setItem(TOKEN_KEY, t) : localStorage.removeItem(TOKEN_KEY));

export class ApiError extends Error {
  constructor(public status: number, public code: string) { super(code); }
}

const MESSAGES: Record<string, string> = {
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
};
export const errorMessage = (e: unknown) =>
  e instanceof ApiError ? MESSAGES[e.code] ?? `Something went wrong (${e.code}).` : "Network error. Is the API running?";

async function raw(method: string, path: string, body?: unknown): Promise<Response> {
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
const json = async <T,>(method: string, path: string, body?: unknown) => (await raw(method, path, body)).json() as Promise<T>;

export const getUser = (): { name: string; email: string } | null => { try { return JSON.parse(localStorage.getItem("aou_user") ?? "null"); } catch { return null; } };
export const setUser = (u: { name: string; email: string } | null) => { if (u) localStorage.setItem("aou_user", JSON.stringify({ name: u.name, email: u.email })); else localStorage.removeItem("aou_user"); };
export interface AuthResult { token: string; user: { id: string; email: string; name: string } }

export const api = {
  register: (email: string, password: string, name: string) => json<AuthResult>("POST", "/auth/register", { email, password, name }),
  login: (email: string, password: string) => json<AuthResult>("POST", "/auth/login", { email, password }),
  listBusinesses: () => json<Business[]>("GET", "/businesses"),
  createBusiness: (b: BusinessInput) => json<Business>("POST", "/businesses", b),
  graph: (id: string) => json<BusinessGraph>("GET", `/businesses/${id}/graph`),
  startInterview: (bid: string) => json<{ sessionId: string; question: string }>("POST", `/businesses/${bid}/interview`),
  answer: (sid: string, answer: string) =>
    json<{ done: false; question: string } | { done: true; profile: BrandProfile }>("POST", `/interviews/${sid}/answer`, { answer }),
  profile: (bid: string) => json<BrandProfile>("GET", `/businesses/${bid}/profile`),
  strategy: (bid: string) => json<StoredStrategy>("GET", `/businesses/${bid}/strategy`),
  makeStrategy: (bid: string) => json<StoredStrategy>("POST", `/businesses/${bid}/strategy`),
  approveStrategy: (bid: string) => json<StoredStrategy>("POST", `/businesses/${bid}/strategy/approve`),
  calendar: (bid: string) => json<CalendarEntry[]>("GET", `/businesses/${bid}/calendar`),
  makeCalendar: (bid: string, startDate: string, weeks: number) => json<CalendarEntry[]>("POST", `/businesses/${bid}/calendar`, { startDate, weeks }),
  editEntry: (id: string, patch: { topic?: string; date?: string; channel?: string; pillar?: string }) => json<CalendarEntry>("PATCH", `/calendar/${id}`, patch),
  approveCalendar: (bid: string) => json<{ approved: number }>("POST", `/businesses/${bid}/calendar/approve`),
  posts: (bid: string) => json<Post[]>("GET", `/businesses/${bid}/posts`),
  requestPost: (bid: string, request: string, opts?: { channel?: string; publishAt?: string }) => json<Post>("POST", `/businesses/${bid}/posts`, { request, ...(opts?.channel ? { channel: opts.channel } : {}), ...(opts?.publishAt ? { publishAt: opts.publishAt } : {}) }),
  post: (id: string) => json<Post>("GET", `/posts/${id}`),
  reviewPost: (id: string, action: "approve" | "reject") => json<Post>("POST", `/posts/${id}/${action}`),
  retryPost: (id: string) => json<Post>("POST", `/posts/${id}/retry`),
  editPost: (id: string, content: PostContent) => json<Post>("PUT", `/posts/${id}/content`, content),
  regeneratePost: (id: string) => json<Post>("POST", `/posts/${id}/regenerate`),
  images: (pid: string) => json<PostImage[]>("GET", `/posts/${pid}/images`),
  makeImage: (pid: string) => json<PostImage>("POST", `/posts/${pid}/images`),
  reviewImage: (id: string, action: "approve" | "reject") => json<PostImage>("POST", `/images/${id}/${action}`),
  publishPost: (postId: string) => json<Post>("POST", `/posts/${postId}/publish`),
  metrics: (postId: string) => json<PostMetrics>("GET", `/posts/${postId}/metrics`),
  saveMetrics: (postId: string, m: PostMetricsInput) => json<PostMetrics>("PUT", `/posts/${postId}/metrics`, m),
  insights: (bizId: string) => json<{ measuredPosts: number; topPosts: { postId: string; request: string; channel: string | null; externalUrl: string | null; metrics: PostMetrics }[] }>("GET", `/businesses/${bizId}/insights`),
  usage: () => json<{ calls: number; errors: number; byModel: Record<string, { calls: number; promptTokens: number; completionTokens: number; errors: number }> }>("GET", "/usage"),
  imageBlobUrl: async (id: string) => URL.createObjectURL(await (await raw("GET", `/images/${id}`)).blob()),
  /** Authenticated download of the publish-ready zip. Caller revokes the URL. */
  exportBlobUrl: async (postId: string) => URL.createObjectURL(await (await raw("GET", `/posts/${postId}/export`)).blob()),
};
