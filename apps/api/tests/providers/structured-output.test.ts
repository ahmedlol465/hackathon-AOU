import { expect, it, vi } from "vitest";
import { z } from "zod";
import { completeJson, StructuredOutputError } from "../../src/providers/structured-output.js";
import { MockProvider, type LlmMessage } from "../../src/providers/llm.js";
import { postContent } from "@aou/shared";

const prompt: LlmMessage[] = [{ role: "system", content: "Return a JSON result." }, { role: "user", content: "Business facts" }];
const schema = z.object({ score: z.number().int().min(1).max(5) });

it("returns validated output and preserves existing tolerant text-list normalization", async () => {
  const llm = new MockProvider(['```json\n{"headline":"Hello","body":"Message","imagePrompt":"Coffee","hashtags":"#coffee"}\n```']);
  expect((await completeJson(llm, prompt, postContent)).hashtags).toEqual(["#coffee"]);
  expect(llm.calls).toHaveLength(1);
});

it("repairs syntax with the prior response and preserves the caller prompt and call snapshots", async () => {
  const original = structuredClone(prompt);
  const llm = new MockProvider(["not JSON", '{"score":4}']);
  expect(await completeJson(llm, prompt, schema)).toEqual({ score: 4 });
  expect(prompt).toEqual(original);
  expect(llm.calls[0]).toEqual(original);
  expect(llm.calls[1]!.slice(0, 2)).toEqual(original);
  expect(llm.calls[1]![2]).toEqual({ role: "assistant", content: "not JSON" });
  expect(llm.calls[1]![3]!.content).toContain("Correct the JSON");
});

it("includes field errors when repairing schema violations and caps repair context", async () => {
  const raw = JSON.stringify({ score: "poor", ignored: "x".repeat(20000) });
  const llm = new MockProvider([raw, '{"score":3}']);
  expect(await completeJson(llm, prompt, schema)).toEqual({ score: 3 });
  expect(llm.calls[1]![2]!.content).toHaveLength(16000);
  expect(llm.calls[1]![3]!.content).toContain("score:");
  expect(llm.calls[1]![3]!.content).toContain("Expected number");
});

it("fails after two invalid responses with a typed format error", async () => {
  const llm = new MockProvider(['{"score":0}', '{"score":6}']);
  const error = await completeJson(llm, prompt, schema).catch((cause: unknown) => cause);
  expect(error).toBeInstanceOf(StructuredOutputError);
  expect((error as Error).message).toContain("Invalid agent output");
  expect((error as StructuredOutputError).issues[0]).toContain("score:");
  expect(llm.calls).toHaveLength(2);
});

it.each(["LLM_API_KEY not set", "LLM request failed: 401", "LLM request failed: 429", "request timed out"])("leaves provider failure %s to transport handling", async (message) => {
  const failure = new Error(message);
  const complete = vi.fn().mockRejectedValue(failure);
  await expect(completeJson({ complete }, prompt, schema)).rejects.toBe(failure);
  expect(complete).toHaveBeenCalledTimes(1);
});

it("does not turn a transport failure during repair into a third model request", async () => {
  const failure = new Error("network unavailable");
  const complete = vi.fn().mockResolvedValueOnce("invalid").mockRejectedValueOnce(failure);
  await expect(completeJson({ complete }, prompt, schema)).rejects.toBe(failure);
  expect(complete).toHaveBeenCalledTimes(2);
});

it("propagates unexpected validator errors without a format retry", async () => {
  const failure = new TypeError("validator bug");
  const brokenSchema = z.unknown().transform(() => { throw failure; });
  const llm = new MockProvider(['{"score":4}']);
  await expect(completeJson(llm, prompt, brokenSchema)).rejects.toBe(failure);
  expect(llm.calls).toHaveLength(1);
});
