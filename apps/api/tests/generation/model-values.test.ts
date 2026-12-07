import { expect, it } from "vitest";
import { evidencePersona, postContent } from "@aou/shared";

const persona = { name: "Sara", segment: "Coffee regular", goal: "Quick coffee", objection: "Long queues", evidenceIds: [], assumptions: ["Values convenience"] };
it("accepts text, arrays and stringified arrays without inventing list content", () => {
  expect(evidencePersona.parse({ ...persona, assumptions: "Values convenience" }).assumptions).toEqual(persona.assumptions);
  expect(evidencePersona.parse({ ...persona, assumptions: '["Values convenience"]' }).assumptions).toEqual(persona.assumptions);
  expect(evidencePersona.parse({ ...persona, evidenceIds: "source-1" }).evidenceIds).toEqual(["source-1"]);
  expect(evidencePersona.parse({ ...persona, evidenceIds: "" }).evidenceIds).toEqual([]);
});
it("still rejects numbers, objects, overlong lists and missing meaningful post content", () => {
  for (const assumptions of [12, true, { text: "guess" }, [null], Array(11).fill("guess")]) expect(evidencePersona.safeParse({ ...persona, assumptions }).success).toBe(false);
  expect(postContent.safeParse({ headline: "  ", body: "Content", imagePrompt: "Visual", hashtags: [] }).success).toBe(false);
});
