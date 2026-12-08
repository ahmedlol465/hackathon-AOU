import { describe, expect, it } from "vitest";
import type { CalendarEntry, Post, PostMetrics, Strategy } from "@aou/shared";
import { bestWeekday, observe } from "../../../src/modules/posts/observation/observe.js";

const strategy: Strategy = { positioning: "p", pillars: [{ name: "Beans", description: "d" }, { name: "Study", description: "d" }], channels: ["instagram", "facebook"], postsPerWeek: 3, kpis: ["reach"] };
const now = new Date("2026-12-07T08:00:00.000Z"); // a Monday
const entry = (over: Partial<CalendarEntry>): CalendarEntry => ({ id: "e1", businessId: "b", date: "2026-12-09", channel: "instagram", pillar: "Beans", topic: "Meet the roaster", status: "approved", ...over });
const post = (over: Partial<Post>): Post => ({
  id: "p1", businessId: "b", request: "r", channel: "instagram", status: "published", research: null, content: { headline: "Warm winter", body: "b", hashtags: [], imagePrompt: "p" },
  firstDraft: null, personaNotes: null, error: null, publishedAt: "2026-12-01T09:00:00.000Z", publishAt: null, externalUrl: null, missedAt: null, ...over,
});
const metrics = (over: Partial<PostMetrics> = {}): PostMetrics => ({ postId: "p1", businessId: "b", recordedAt: "2026-12-02T09:00:00.000Z", reach: 900, likes: 40, comments: 5, shares: 2, ...over });

describe("observation before generating", () => {
  it("fills the earliest open day in the plan, skipping used and past days", () => {
    const calendar = [
      entry({ id: "past", date: "2026-12-06" }),
      entry({ id: "used", date: "2026-12-08", usedByPostId: "p9" }),
      entry({ id: "next", date: "2026-12-09", status: "draft", topic: "Quiet hours" }),
      entry({ id: "later", date: "2026-12-10" }),
    ];
    const seen = observe({ calendar, recorded: [], strategy, now });
    expect(seen.slot).toMatchObject({ date: "2026-12-09", topic: "Quiet hours", entryId: "next" });
    expect(seen.summary).toContain("Next open day in your plan");
  });

  it("falls back to the weekday that engaged best, judged only after 24 hours", () => {
    const calendar = [entry({ id: "used", usedByPostId: "p1" })];
    const recorded = [
      { post: post({ id: "mon", publishedAt: "2026-11-30T09:00:00.000Z" }), metrics: metrics({ reach: 100, likes: 2, comments: 0, shares: 0 }) },
      { post: post({ id: "wed", publishedAt: "2026-12-02T09:00:00.000Z" }), metrics: metrics({ reach: 4000, likes: 300, comments: 40, shares: 20 }) },
      { post: post({ id: "fresh", publishedAt: "2026-12-06T22:00:00.000Z" }), metrics: metrics({ reach: 99999, likes: 9999 }) },
    ];
    expect(bestWeekday(recorded, now)).toBe(3); // Wednesday
    const seen = observe({ calendar, recorded, strategy, now });
    expect(seen.slot.date).toBe("2026-12-09");
    expect(seen.slot.entryId).toBeNull();
    expect(seen.judged).toBe(2);
    expect(seen.pending).toBe(1);
    expect(seen.summary).toContain("the day that engaged best so far");
  });

  it("hands the recorded results to the generation agents and leaves the fresh ones out", () => {
    const recorded = [
      { post: post({ id: "old", publishedAt: "2026-12-02T09:00:00.000Z" }), metrics: metrics({ reach: 900, notes: "Reels outperformed" }) },
      { post: post({ id: "new", publishedAt: "2026-12-07T07:00:00.000Z" }), metrics: metrics({ reach: 5000 }) },
    ];
    const seen = observe({ calendar: [entry({})], recorded, strategy, now });
    expect(seen.evidence).toHaveLength(1);
    expect(seen.evidence[0]).toMatchObject({ url: "app://posts/old" });
    expect(seen.evidence[0]!.observation).toContain("Reach 900");
    expect(seen.evidence[0]!.observation).toContain("Reels outperformed");
    expect(seen.summary).toContain("not judged yet");
  });
});
