import { z } from "zod";

export const registerInput = z.object({
  email: z.string().email().max(254),
  password: z.string().min(8).max(128),
  name: z.string().min(1).max(100),
});
export type RegisterInput = z.infer<typeof registerInput>;

export const loginInput = z.object({ email: z.string().email(), password: z.string().min(1) });
export type LoginInput = z.infer<typeof loginInput>;

/** What the owner tells us on the sign-up form, before the AI interview. */
export const intake = z.object({
  offerings: z.string().max(1000).optional(),
  audience: z.string().max(500).optional(),
  tone: z.string().max(300).optional(),
  notes: z.string().max(2000).optional(),
});
export type Intake = z.infer<typeof intake>;

export const businessInput = z.object({
  name: z.string().min(1).max(120),
  industry: z.string().min(1).max(80),
  website: z.string().url().optional(),
  country: z.string().length(2).optional(),
  description: z.string().max(2000).optional(),
  intake: intake.optional(),
});
export type BusinessInput = z.infer<typeof businessInput>;

export interface Business extends BusinessInput {
  id: string;
  ownerId: string;
  createdAt: string;
}

export const brandProfile = z.object({
  summary: z.string(),
  audience: z.string(),
  tone: z.array(z.string()).min(1),
  valueProps: z.array(z.string()).min(1),
  competitors: z.array(z.string()).default([]),
  goals: z.array(z.string()).min(1),
  colors: z.array(z.string()).default([]),
});
export type BrandProfile = z.infer<typeof brandProfile>;

export interface ChatTurn { role: "assistant" | "user"; content: string }
export interface InterviewSession {
  id: string;
  businessId: string;
  status: "active" | "done";
  transcript: ChatTurn[];
}
export const answerInput = z.object({ answer: z.string().min(1).max(4000) });

export const strategy = z.object({
  positioning: z.string(),
  pillars: z.array(z.object({ name: z.string(), description: z.string() })).min(1).max(6),
  channels: z.array(z.string()).min(1).max(5),
  postsPerWeek: z.number().int().min(1).max(14),
  kpis: z.array(z.string()).min(1),
});
export type Strategy = z.infer<typeof strategy>;

/** Canonical channel ids. LLMs return free-form channel names ("Instagram Reels/Stories"); everything normalizes to these. */
export const KNOWN_CHANNELS = ["instagram", "facebook", "tiktok", "linkedin", "x", "youtube", "email", "whatsapp", "blog"] as const;
export type Channel = (typeof KNOWN_CHANNELS)[number];
export function normalizeChannel(raw: string): Channel | null {
  const s = raw.toLowerCase();
  if (/insta|\big\b/.test(s)) return "instagram";
  if (s.includes("facebook") || s.includes("meta")) return "facebook";
  if (s.includes("tiktok")) return "tiktok";
  if (s.includes("linkedin")) return "linkedin";
  if (s.includes("twitter") || /\bx\b/.test(s)) return "x";
  if (s.includes("youtube") || s.includes("shorts")) return "youtube";
  if (s.includes("email") || s.includes("newsletter")) return "email";
  if (s.includes("whatsapp")) return "whatsapp";
  if (s.includes("blog") || s.includes("website")) return "blog";
  return null;
}
export type ApprovalStatus = "draft" | "approved";
export interface StoredStrategy { strategy: Strategy; status: ApprovalStatus }

export interface CalendarEntry {
  id: string;
  businessId: string;
  date: string; // YYYY-MM-DD
  channel: string;
  pillar: string;
  topic: string;
  status: ApprovalStatus;
}
export type NewCalendarEntry = Omit<CalendarEntry, "id" | "businessId" | "status">;

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
export const calendarRequest = z.object({ startDate: isoDate, weeks: z.number().int().min(1).max(4).default(4) });
export const entryPatch = z.object({
  date: isoDate.optional(),
  channel: z.string().min(1).optional(),
  pillar: z.string().min(1).optional(),
  topic: z.string().min(1).max(300).optional(),
});
export type EntryPatch = z.infer<typeof entryPatch>;

export type PostStatus = "queued" | "researching" | "writing" | "reviewing" | "draft_ready" | "approved" | "rejected" | "failed" | "published";
/** An audience persona the strategist derives to review a draft (spec: 1-3 persona sub-agents). */
export const audiencePersona = z.object({ name: z.string().min(1).max(80), segment: z.string().min(1).max(300) });
export type AudiencePersona = z.infer<typeof audiencePersona>;
/** One persona's verdict on the draft, kept so the user can see why the post changed. */
export const personaNote = z.object({ persona: z.string(), opinion: z.string() });
export type PersonaNote = z.infer<typeof personaNote>;
export const postContent = z.object({
  headline: z.string(),
  body: z.string(),
  hashtags: z.array(z.string()).default([]),
  imagePrompt: z.string(),
});
export type PostContent = z.infer<typeof postContent>;
export interface Post {
  id: string;
  businessId: string;
  request: string;
  channel: string | null;
  status: PostStatus;
  research: string | null;
  content: PostContent | null;
  /** The combined draft before persona review; null when the personas left it unchanged. */
  firstDraft: PostContent | null;
  /** What each persona said about the draft, in the order they reviewed it. */
  personaNotes: PersonaNote[] | null;
  error: string | null;
  publishedAt: string | null;
  /** When the user asked to publish later (ISO datetime); null means post now. */
  publishAt: string | null;
  /** Link to the post on the platform, when the publisher returns one. */
  externalUrl: string | null;
}
export const postRequest = z.object({
  request: z.string().min(3).max(1000),
  channel: z.string().min(1).optional(),
  /** ISO datetime to publish later; omitted means post now. */
  publishAt: z.string().refine((v) => !Number.isNaN(Date.parse(v)), "invalid datetime").optional(),
});

export interface PostImage {
  id: string;
  postId: string;
  prompt: string;
  mime: string;
  status: "draft" | "approved" | "rejected";
}

export const postMetrics = z.object({
  reach: z.number().int().min(0).default(0),
  likes: z.number().int().min(0).default(0),
  comments: z.number().int().min(0).default(0),
  shares: z.number().int().min(0).default(0),
  notes: z.string().max(1000).optional(),
});
export type PostMetricsInput = z.infer<typeof postMetrics>;
export interface PostMetrics extends PostMetricsInput {
  postId: string;
  businessId: string;
  recordedAt: string;
}

/** Knowledge graph of a business: what it sells, who it targets, who it competes with. */
export const GRAPH_NODE_TYPES = ["business", "product", "audience", "competitor", "goal", "tone", "value", "location"] as const;
export type GraphNodeType = (typeof GRAPH_NODE_TYPES)[number];
export interface GraphNode { id: string; type: GraphNodeType; label: string }
export interface GraphEdge { from: string; to: string; relation: string }
export interface BusinessGraph { nodes: GraphNode[]; edges: GraphEdge[] }
