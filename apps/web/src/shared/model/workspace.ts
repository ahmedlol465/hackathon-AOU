import type { BrandProfile, CalendarEntry, Post, StoredStrategy } from "@aou/shared";

export type Page = "dashboard" | "business" | "creating" | "plan" | "studio" | "media" | "analytics" | "settings";
export const WORKING = new Set(["queued", "researching", "writing", "reviewing"]);

export interface BizData {
  loaded: boolean;
  error?: string;
  profile: BrandProfile | null;
  strategy: StoredStrategy | null;
  calendar: CalendarEntry[];
  posts: Post[];
}

export const progressOf = (d: BizData) => ({
  profile: !!d.profile,
  strategy: d.strategy?.status === "approved",
  calendar: d.calendar.length > 0 && d.calendar.every((e) => e.status === "approved"),
});
export const nextPage = (d: BizData): Page => {
  if (!d.profile) return "business";
  if (!d.strategy) return "creating";
  if (d.strategy.status !== "approved") return "plan";
  return progressOf(d).calendar ? "studio" : "plan";
};
