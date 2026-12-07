import { z } from "zod";

/** Normalize representation only. Never invent missing semantic values or stringify objects. */
export function modelTextList(maxItems: number, maxLength = 1000) {
  return z.preprocess((value) => {
    if (typeof value !== "string") return value;
    const text = value.trim();
    if (!text) return [];
    if (text.startsWith("[")) { try { return JSON.parse(text); } catch { /* treat as one literal string */ } }
    return [text];
  }, z.array(z.string().trim().min(1).max(maxLength)).max(maxItems));
}
