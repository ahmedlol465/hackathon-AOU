import type {
  BrandProfile, Business, BusinessGraph, CalendarEntry, GenerationRun, Post, PostImage, PostMetrics, StoredStrategy,
} from "@aou/shared";
import type { BizData } from "../../src/shared/model/workspace";

/** Shared fixtures for the page tests. One place to change when a contract changes. */

export const business: Business = {
  id: "biz-1", ownerId: "user-1", createdAt: "2026-12-01T00:00:00.000Z", name: "Cafe Luna", industry: "coffee", autoPublish: false,
};

export const profile: BrandProfile = {
  summary: "Cozy neighbourhood cafe", audience: "Students and remote workers", tone: ["warm"],
  valueProps: ["Fresh roast"], competitors: ["Bean There"], goals: ["Grow footfall"], colors: ["#7b4a2d"],
};

export const strategy: StoredStrategy = {
  status: "approved",
  strategy: {
    positioning: "The quiet cafe with the best beans",
    pillars: [{ name: "Beans", description: "Where the coffee comes from" }],
    channels: ["instagram", "facebook"], postsPerWeek: 2, kpis: ["reach"],
  },
};

export const draftStrategy: StoredStrategy = { ...strategy, status: "draft" };

export const entry = (over: Partial<CalendarEntry> = {}): CalendarEntry => ({
  id: "e1", businessId: business.id, date: "2026-12-07", channel: "instagram", pillar: "Beans", topic: "Meet the roaster", status: "draft", ...over,
});

export const post = (over: Partial<Post> = {}): Post => ({
  id: "p1", businessId: business.id, request: "announce winter menu", channel: "instagram", status: "draft_ready",
  research: null, content: { headline: "Warm winter", body: "Come in from the cold.", hashtags: ["#cozy"], imagePrompt: "a latte" },
  firstDraft: null, personaNotes: null, error: null, publishedAt: null, publishAt: null, externalUrl: null, missedAt: null, ...over,
});

export const image = (over: Partial<PostImage> = {}): PostImage => ({
  id: "i1", postId: post().id, prompt: "a latte", mime: "image/png", status: "draft", ...over,
});

export const metrics = (over: Partial<PostMetrics> = {}): PostMetrics => ({
  postId: post().id, businessId: business.id, recordedAt: "2026-12-07T00:00:00.000Z", reach: 1200, likes: 80, comments: 4, shares: 2, ...over,
});

export const graph: BusinessGraph = {
  nodes: [
    { id: "n0", type: "business", label: "Cafe Luna" },
    { id: "n1", type: "product", label: "Specialty coffee" },
    { id: "n2", type: "audience", label: "Students" },
  ],
  edges: [
    { from: "n0", to: "n1", relation: "sells" },
    { from: "n0", to: "n2", relation: "targets" },
  ],
};

export const run = (over: Partial<GenerationRun> = {}): GenerationRun => ({
  id: "run-1", postId: post().id, createdAt: "2026-12-07T00:00:00.000Z", status: "completed", feedback: "",
  evidence: [], next: "done", context: "", country: "EG", request: "announce winter menu", channel: "instagram",
  market: "", culture: "", creative: null, audience: null,
  drafts: [{ version: 0, content: post().content!, rationale: "Kept the brief", createdAt: "2026-12-07T00:00:00.000Z" }],
  rounds: [{ round: 1, draftVersion: 0, reviews: [{ persona: "Sara", status: "complete", approve: true, opinion: "Clear benefit" }] }],
  error: null, ...over,
});

export const data = (over: Partial<BizData> = {}): BizData => ({
  loaded: true, profile, strategy, calendar: [entry()], posts: [], ...over,
});
