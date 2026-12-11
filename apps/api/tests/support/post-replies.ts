import type { PostContent } from "@aou/shared";
import type { LlmMessage } from "../../src/providers/llm.js";
export const testPersonas = [
  { name: "Sara", segment: "student seeking a quiet workspace", goal: "Study comfortably", objection: "Unclear practical benefits", evidenceIds: [], assumptions: ["This segment may value quiet seating"] },
  { name: "Omar", segment: "regular buying coffee before work", goal: "Quick reliable coffee", objection: "Vague offers", evidenceIds: [], assumptions: ["This segment may value convenience"] },
];
export function postReply(messages: LlmMessage[], content: PostContent): string {
  const system = messages[0]?.content ?? "";
  if (system.startsWith("You are a marketing researcher")) return "- hook";
  if (system.startsWith("You are a local culture advisor")) return "- culture note";
  if (system.startsWith("You are an audience strategist")) return JSON.stringify(testPersonas);
  if (system.startsWith("You are a cultural auditor")) {
    const input = JSON.parse(messages[1]!.content);
    return JSON.stringify({ findings: [], consistency: (input.reviews ?? []).filter((r: { status: string }) => r.status === "complete").map((r: { persona: string }) => ({ persona: r.persona, consistent: true, reason: "Response matches the fixed goal and barrier" })) });
  }
  if (system.startsWith("You are a persona reviewer")) {
    const input = JSON.parse(messages[1]!.content);
    const review = { approve: true, opinion: "The benefit is clear", scores: { clarity: 4, relevance: 4, trust: 4 } };
    return JSON.stringify(input.personas ? input.personas.map((persona: { name: string; simulation: { situation: string } }) => ({ persona: persona.name, ...review, opinion: `${persona.name}: ${persona.simulation.situation}. ${review.opinion}` })) : review);
  }
  if (system.startsWith("You are a combination editor")) return JSON.stringify({ content, rationale: "Preserved the brief and considered the audience's objections." });
  return JSON.stringify(content);
}
