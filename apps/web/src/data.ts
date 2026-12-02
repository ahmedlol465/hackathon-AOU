import { useCallback, useEffect, useRef, useState } from "react";
import type { Business, BrandProfile, CalendarEntry, Post, StoredStrategy } from "@aou/shared";
import { api } from "./api";

export type Page = "dashboard" | "business" | "creating" | "plan" | "studio" | "media" | "analytics" | "settings";
export const WORKING = new Set(["queued", "researching", "writing", "reviewing"]);

export interface BizData {
  loaded: boolean;
  profile: BrandProfile | null;
  strategy: StoredStrategy | null;
  calendar: CalendarEntry[];
  posts: Post[];
}
const EMPTY: BizData = { loaded: false, profile: null, strategy: null, calendar: [], posts: [] };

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

/** Loads everything the screens need for one business, and keeps posts fresh while the agents work. */
export function useBusinessData(business: Business | null) {
  const [d, setD] = useState<BizData>(EMPTY);
  const timer = useRef<ReturnType<typeof setTimeout>>();
  const id = business?.id;

  const refresh = useCallback(async () => {
    if (!id) return;
    const [profile, strategy, calendar, posts] = await Promise.all([
      api.profile(id).catch(() => null), api.strategy(id).catch(() => null), api.calendar(id).catch(() => []), api.posts(id).catch(() => []),
    ]);
    setD({ loaded: true, profile, strategy, calendar, posts });
  }, [id]);

  useEffect(() => { setD(EMPTY); void refresh(); }, [refresh]);
  useEffect(() => {
    clearTimeout(timer.current);
    if (d.posts.some((p) => WORKING.has(p.status))) timer.current = setTimeout(() => void refresh(), 2000);
    return () => clearTimeout(timer.current);
  }, [d, refresh]);
  return { d, refresh };
}
