import { expect, it, vi } from "vitest";
import type { BrandProfile, Business, Strategy } from "@aou/shared";
import { buildInterviewGraph, MAX_ADAPTIVE_ANSWERS } from "../../src/modules/business/ai/interview.js";
import { generateCalendar, generateStrategy } from "../../src/modules/planning/ai/generate.js";
import { MockProvider, type LLMProvider } from "../../src/providers/llm.js";

const business: Business = { id: "business", ownerId: "owner", name: "Cafe", industry: "coffee", country: "EG", description: "Specialty coffee for students", createdAt: "2026-12-07T00:00:00.000Z", autoPublish: false };
const profile: BrandProfile = { summary: "Cafe", audience: "Students", tone: ["warm"], valueProps: ["Quiet seating"], competitors: [], goals: ["More visits"], colors: [] };
const strategy: Strategy = { positioning: "Quiet coffee spot", pillars: [{ name: "Coffee", description: "Behind the beans" }], channels: ["instagram"], postsPerWeek: 2, kpis: ["reach"] };
const buildProfile = (llm: LLMProvider) => buildInterviewGraph(llm).invoke({
  business, transcript: Array.from({ length: MAX_ADAPTIVE_ANSWERS }, () => ({ role: "user" as const, content: "Quiet seating and specialty coffee" })),
  nextQuestion: null, profile: null,
});

it("repairs profile field errors with the same conversation and known business facts", async () => {
  const llm = new MockProvider([JSON.stringify({ ...profile, tone: [123] }), JSON.stringify(profile)]);
  expect((await buildProfile(llm)).profile).toEqual(profile);
  expect(llm.calls[1]![1]!.content).toContain(business.description);
  expect(llm.calls[1]![1]!.content).toContain("Quiet seating and specialty coffee");
  expect(llm.calls[1]!.at(-1)!.content).toContain("tone.0:");
});

it("repairs strategy output before applying channel normalization", async () => {
  const llm = new MockProvider([JSON.stringify({ ...strategy, kpis: {} }), JSON.stringify({ ...strategy, channels: ["Instagram"] })]);
  expect((await generateStrategy(llm, business, profile)).channels).toEqual(["instagram"]);
  expect(llm.calls[1]!.at(-1)!.content).toContain("kpis:");
});

it("repairs calendar JSON while preserving off-strategy entry filtering", async () => {
  const entries = [{ day: 0, channel: "Instagram", pillar: "Coffee", topic: "Meet the roaster" }, { day: 1, channel: "unknown", pillar: "Coffee", topic: "Discard" }];
  const llm = new MockProvider(["missing JSON", JSON.stringify(entries)]);
  expect(await generateCalendar(llm, business, strategy, "2026-12-07", 1)).toEqual([{ date: "2026-12-07", channel: "instagram", pillar: "Coffee", topic: "Meet the roaster" }]);
  expect(llm.calls[1]!.at(-1)!.content).toContain("Correct the JSON");
});

it.each(["profile", "strategy", "calendar"] as const)("does not multiply provider retries in %s generation", async (operation) => {
  const failure = new Error("LLM request failed: 401");
  const complete = vi.fn().mockRejectedValue(failure);
  const llm = { complete };
  const pending = operation === "profile" ? buildProfile(llm) : operation === "strategy" ? generateStrategy(llm, business, profile) : generateCalendar(llm, business, strategy, "2026-12-07", 1);
  await expect(pending).rejects.toBe(failure);
  expect(complete).toHaveBeenCalledTimes(1);
});
