import { z } from "zod";
import { strategy as strategySchema, type BrandProfile, type Business, type NewCalendarEntry, type Strategy } from "@aou/shared";
import { extractJson } from "./interview/graph.js";
import type { LLMProvider } from "./llm.js";

async function jsonWithRetry<T>(llm: LLMProvider, messages: Parameters<LLMProvider["complete"]>[0], parse: (x: unknown) => T): Promise<T> {
  let err: unknown;
  for (let i = 0; i < 2; i++) {
    try { return parse(extractJson(await llm.complete(messages))); } catch (e) { err = e; }
  }
  throw new Error(`generation failed: ${(err as Error).message}`);
}

export function generateStrategy(llm: LLMProvider, b: Business, p: BrandProfile): Promise<Strategy> {
  return jsonWithRetry(llm, [
    { role: "system", content: "You are a marketing strategist. Return ONLY JSON with keys: positioning (string), pillars ([{name, description}], max 6), channels (string[], max 5), postsPerWeek (integer 1-14), kpis (string[])." },
    { role: "user", content: `Business: ${b.name} (${b.industry})\nBrand profile: ${JSON.stringify(p)}` },
  ], (x) => strategySchema.parse(x));
}

const MAX_ENTRIES = 60;
const planned = z.array(z.object({
  day: z.number().int(), channel: z.string(), pillar: z.string(), topic: z.string().min(1).max(300),
}));

export function addDays(iso: string, n: number): string {
  const d = new Date(`${iso}T00:00:00Z`);
  if (Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== iso) throw new Error("bad date");
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

/** Entries off-strategy (unknown channel/pillar) or outside the window are dropped, never trusted. */
export async function generateCalendar(llm: LLMProvider, b: Business, s: Strategy, startDate: string, weeks: number): Promise<NewCalendarEntry[]> {
  addDays(startDate, 0);
  const raw = await jsonWithRetry(llm, [
    { role: "system", content: `You plan a social media calendar. Return ONLY a JSON array of {day (0-${weeks * 7 - 1}), channel, pillar, topic}. About ${s.postsPerWeek} posts per week. Use only the given channels and pillars.` },
    { role: "user", content: `Business: ${b.name} (${b.industry})\nStrategy: ${JSON.stringify(s)}\nWeeks: ${weeks}` },
  ], (x) => planned.parse(x));
  const pillars = new Set(s.pillars.map((p) => p.name));
  const channels = new Set(s.channels);
  const entries = raw
    .filter((e) => e.day >= 0 && e.day < weeks * 7 && pillars.has(e.pillar) && channels.has(e.channel))
    .slice(0, MAX_ENTRIES)
    .map((e) => ({ date: addDays(startDate, e.day), channel: e.channel, pillar: e.pillar, topic: e.topic }))
    .sort((a, b2) => a.date.localeCompare(b2.date));
  if (!entries.length) throw new Error("generation failed: no valid entries");
  return entries;
}
