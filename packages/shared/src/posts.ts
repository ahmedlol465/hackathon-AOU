import { z } from "zod";
import { audienceEvidence } from "./generation.js";
import { modelTextList } from "./model-values.js";

export const POST_STATUSES = ["queued", "researching", "writing", "reviewing", "draft_ready", "approved", "rejected", "failed", "published"] as const;
export type PostStatus = typeof POST_STATUSES[number];
/** An audience persona the strategist derives to review a draft (spec: 1-3 persona sub-agents). */
export const audiencePersona = z.object({ name: z.string().min(1).max(80), segment: z.string().min(1).max(300) });
export type AudiencePersona = z.infer<typeof audiencePersona>;
/** One persona's verdict on the draft, kept so the user can see why the post changed. */
export const personaNote = z.object({ persona: z.string(), opinion: z.string() });
export type PersonaNote = z.infer<typeof personaNote>;
export const postContent = z.object({
  headline: z.string().trim().min(1).max(300),
  body: z.string().trim().min(1).max(12000),
  // A tag is stored the way it is written in a post: a model that answers "coffee" still means "#coffee".
  hashtags: modelTextList(30, 100).transform((list) => list.map((tag) => tag.replace(/^#*\s*/, "")).filter(Boolean).map((tag) => `#${tag}`)).default([]),
  imagePrompt: z.string().trim().min(1).max(4000),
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
  /** When a scheduled time passed long ago without the post going out; it goes back to drafts. */
  missedAt: string | null;
}
export const postRequest = z.object({
  evidence: z.array(audienceEvidence).max(20).default([]).refine((items) => new Set(items.map((x) => x.id)).size === items.length, "Duplicate evidence id"),
  request: z.string().trim().min(3).max(1000),
  channel: z.string().min(1).optional(),
  /** The calendar entry this brief came from, when the owner started from a planned idea. */
  entryId: z.string().uuid().optional(),
  /** ISO datetime to publish later; omitted means post now. */
  publishAt: z.string().datetime({ offset: true }).refine((v) => Date.parse(v) > Date.now(), "Choose a future date and time").optional(),
});
