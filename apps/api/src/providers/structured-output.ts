import { z } from "zod";
import { extractJson } from "../lib/parse-json.js";
import type { LLMProvider, LlmMessage } from "./llm.js";

const MAX_ATTEMPTS = 2;
const MAX_REPAIR_RESPONSE = 16_000;

export class StructuredOutputError extends Error {
  constructor(readonly issues: string[]) {
    super(`Invalid agent output: ${issues.join("; ").slice(0, 200)}`);
    this.name = "StructuredOutputError";
  }
}

/** Provider handles transport retries; this layer repairs only invalid JSON/schema output. */
export async function completeJson<T extends z.ZodTypeAny>(
  llm: LLMProvider,
  prompt: readonly LlmMessage[],
  schema: T,
): Promise<z.output<T>> {
  const messages = prompt.map((message) => ({ ...message }));
  let issues: string[] = [];
  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
    // Fresh snapshots also prevent a provider/test double from retaining a mutated prompt.
    const raw = await llm.complete(messages.map((message) => ({ ...message })));
    try { return schema.parse(extractJson(raw)); }
    catch (error) {
      if (!(error instanceof SyntaxError) && !(error instanceof z.ZodError)) throw error;
      issues = error instanceof z.ZodError
        ? error.issues.map((issue) => `${issue.path.join(".") || "response"}: ${issue.message}`)
        : ["Return valid JSON without surrounding prose"];
      if (attempt + 1 < MAX_ATTEMPTS) messages.push(
        { role: "assistant", content: raw.slice(0, MAX_REPAIR_RESPONSE) },
        { role: "user", content: `Correct the JSON representation while preserving the facts. ${issues.join("; ").slice(0, 4000)}. List-valued fields must be JSON arrays. Return only the corrected JSON.` },
      );
    }
  }
  throw new StructuredOutputError(issues);
}
