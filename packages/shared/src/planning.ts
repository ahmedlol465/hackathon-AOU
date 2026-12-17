import { z } from "zod";

export const strategy = z.object({
  positioning: z.string(),
  pillars: z.array(z.object({ name: z.string(), description: z.string() })).min(1).max(6),
  channels: z.array(z.string()).min(1).max(5),
  postsPerWeek: z.number().int().min(1).max(14),
  /**
   * Why this many posts a week.
   *
   * There is no default: a koshary place and a B2B integrator should not share a cadence, so the
   * number is a decision with a reason attached, and the weekly cycle can revise both.
   */
  cadenceReason: z.string().max(400).optional(),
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
  /** The post this planned idea became, once the owner used it; used ideas are not offered again. */
  usedByPostId?: string | null;
}
export type NewCalendarEntry = Omit<CalendarEntry, "id" | "businessId" | "status">;

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
export const calendarRequest = z.object({ startDate: isoDate, weeks: z.number().int().min(1).max(4).default(4) });
/** One entry the owner adds to a day by hand. */
export const newEntryInput = z.object({
  date: isoDate,
  channel: z.string().min(1),
  pillar: z.string().min(1),
  topic: z.string().trim().min(1).max(300),
});
export type NewEntryInput = z.infer<typeof newEntryInput>;
export const entryPatch = z.object({
  date: isoDate.optional(),
  channel: z.string().min(1).optional(),
  pillar: z.string().min(1).optional(),
  topic: z.string().min(1).max(300).optional(),
});
export type EntryPatch = z.infer<typeof entryPatch>;
