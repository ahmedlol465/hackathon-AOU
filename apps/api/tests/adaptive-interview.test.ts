import { expect, it } from "vitest";
import { buildInterviewGraph, MAX_ADAPTIVE_ANSWERS, profileFromAnswers, nextScriptedQuestion, SCRIPTED_QUESTIONS } from "../src/modules/business/ai/interview.js";
import { MockProvider } from "../src/providers/llm.js";
import type { Business, ChatTurn } from "@aou/shared";
const business: Business = { id: "b", ownerId: "o", name: "Cafe", industry: "coffee", createdAt: "", autoPublish: false };
const profile = { summary: "s", audience: "Workers", tone: ["Warm"], valueProps: ["Quiet"], competitors: [], goals: ["Visits"], colors: [] };
const transcript = (count: number): ChatTurn[] => Array.from({ length: count }, (_, i) => [{ role: "assistant" as const, content: `Specific question ${i}` }, { role: "user" as const, content: `Specific answer ${i}` }]).flat();
it("continues a structured follow-up and includes the entire conversation", async () => {
  const llm = new MockProvider([JSON.stringify({ done: false, question: "You mentioned office workers. When do they visit?", reason: "Buying situation missing" })]);
  const out = await buildInterviewGraph(llm).invoke({ business, transcript: transcript(3), nextQuestion: null, profile: null });
  expect(out.profile).toBeNull(); expect(out.nextQuestion).toContain("office workers");
  expect(llm.calls[0]?.some(message => message.content === "Specific answer 2")).toBe(true);
});
it("can finish after three answers and always finishes by the ten-answer budget", async () => {
  const llm = new MockProvider([JSON.stringify({ done: true, question: "", reason: "Enough useful facts" }), JSON.stringify(profile)]);
  expect((await buildInterviewGraph(llm).invoke({ business, transcript: transcript(3), nextQuestion: null, profile: null })).profile).toEqual(profile);
  const capped = new MockProvider([JSON.stringify(profile)]);
  expect((await buildInterviewGraph(capped).invoke({ business, transcript: transcript(MAX_ADAPTIVE_ANSWERS), nextQuestion: null, profile: null })).profile).toEqual(profile);
  expect(capped.calls).toHaveLength(1);
});
it("does not assign answers to unknown dynamic questions to arbitrary profile fields", () => {
  const result = profileFromAnswers(business, transcript(3));
  expect(result.summary).toContain("Specific answer");
  expect(result.audience).not.toBe("Specific answer 1");
  expect(result.competitors).toEqual([]);
});
it("does not repeat a scripted question that the model already asked out of order", () => {
  const history: ChatTurn[] = [{ role: "assistant", content: SCRIPTED_QUESTIONS[1] }, { role: "user", content: "Office workers" }];
  expect(nextScriptedQuestion(history)).toBe(SCRIPTED_QUESTIONS[2]);
});
