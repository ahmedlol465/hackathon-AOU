import { expect, it, vi } from "vitest";
import { brandProfile, type Business, type ChatTurn } from "@aou/shared";
import { advanceInterview } from "../../../src/modules/business/ai/interview-runner.js";
import { MockProvider } from "../../../src/providers/llm.js";
import { withOutputLanguage } from "../../../src/providers/language.js";

const business: Business = { id: "biz", ownerId: "owner", name: "Cafe", industry: "coffee", country: "EG", description: "Coffee and quiet seating near campus", intake: { audience: "Students", language: "en" }, createdAt: "2026-12-07T00:00:00Z" };

it("uses the first real question and answer as context for a conversational follow-up", async () => {
  const llm = new MockProvider(["Which drink should we focus on?", "Why do students choose that drink?"]);
  const first = await advanceInterview(llm, business, []);
  const transcript: ChatTurn[] = [first.question!, { role: "user", content: "Affordable iced coffee for students" }];
  const next = await advanceInterview(llm, business, transcript);
  expect(next.mode).toBe("ai");
  expect(llm.calls[1]).toEqual(expect.arrayContaining([
    expect.objectContaining({ role: "assistant", content: first.question!.content }),
    expect.objectContaining({ role: "user", content: "Affordable iced coffee for students" }),
  ]));
  expect(llm.calls[1]![0]!.content).toContain("acknowledge the latest answer");
});

it("finishes with real owner answers after a quota failure and does not retry the depleted provider each turn", async () => {
  const complete = vi.fn().mockRejectedValue(new Error("LLM request failed: 429"));
  const transcript: ChatTurn[] = [];
  let result = await advanceInterview({ complete }, business, transcript);
  const answers = ["Iced coffee", "A quiet study break", "Friendly", "Quiet seating", "I do not know yet", "More weekday visits"];
  for (const answer of answers) {
    expect(result.mode).toBe("guided"); transcript.push(result.question!, { role: "user", content: answer });
    result = await advanceInterview({ complete }, business, transcript);
  }
  expect(complete).toHaveBeenCalledTimes(1);
  expect(result.profile).toMatchObject({ source: "guided", goals: ["More weekday visits"], colors: [] });
  expect(brandProfile.safeParse(result.profile).success).toBe(true);
  for (const answer of answers) expect(result.profile!.summary).toContain(answer);
});

it("preserves AI-era answers when a later question fails, without guessing which profile field they belong to", async () => {
  const transcript: ChatTurn[] = [{ role: "assistant", source: "ai", content: "What should a customer know?" }, { role: "user", content: "Our price changes weekly" }];
  const llm = { complete: vi.fn().mockRejectedValue(new Error("LLM request failed: 503")) };
  let next = await advanceInterview(llm, business, transcript);
  for (let i = 1; i < 6; i++) { transcript.push(next.question!, { role: "user", content: `Owner detail ${i}` }); next = await advanceInterview(llm, business, transcript); }
  expect(next.profile!.summary).toContain("Our price changes weekly");
  expect(next.profile!.valueProps).not.toContain("Our price changes weekly");
  expect(llm.complete).toHaveBeenCalledTimes(1);
});

it("uses Arabic guided questions and never writes sample customer answers", async () => {
  const result = await advanceInterview({ complete: async () => { throw new Error("LLM_API_KEY not set"); } }, { ...business, intake: { language: "ar" } }, []);
  expect(result.question?.content).toMatch(/[\u0600-\u06ff]/);
  expect(result.question?.role).toBe("assistant"); expect(result.profile).toBeNull();
});

it("does not trust a model to label its own profile as guided", async () => {
  const llm = new MockProvider(() => JSON.stringify({ source: "guided", summary: "Summary", audience: "Students", tone: ["Friendly"], valueProps: ["Quiet seating"], competitors: [], goals: ["More visits"], colors: [] }));
  const result = await advanceInterview(withOutputLanguage(llm, "en"), business, Array.from({ length: 6 }, () => ({ role: "user" as const, content: "Real answer" })));
  expect(result.mode).toBe("ai"); expect(result.profile?.source).toBeUndefined();
});
