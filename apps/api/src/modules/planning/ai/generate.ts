import { z } from "zod";
import { KNOWN_CHANNELS, normalizeChannel, strategy as strategySchema, type BrandProfile, type Business, type Channel, type NewCalendarEntry, type Strategy } from "@aou/shared";
import { completeJson } from "../../../providers/structured-output.js";
import type { LLMProvider } from "../../../providers/llm.js";

export async function generateStrategy(llm: LLMProvider, b: Business, p: BrandProfile): Promise<Strategy> {
  const parsed = await completeJson(llm, [
    { role: "system", content: `You are a marketing strategist. Return ONLY JSON with keys: positioning (string), pillars ([{name, description}], max 6), channels (string[], max 5, from: ${KNOWN_CHANNELS.join(", ")}), postsPerWeek (integer 1-14), cadenceReason (one sentence), kpis (string[]).
There is no default number of posts a week. Decide it for this business from what it sells, where it sells it, how often its customers buy, how much it has to say, and who is there to answer comments; then say why in cadenceReason. A neighbourhood food place and a B2B software shop must not land on the same number.` },
    { role: "user", content: `Business: ${b.name} (${b.industry})\nCountry: ${b.country ?? "unknown"}\nDescription: ${b.description ?? "Not provided"}\nBrand profile: ${JSON.stringify(p)}` },
  ], strategySchema);
  // LLMs return free-form channel names; normalize to canonical ids, dedupe, never trust unknowns.
  const channels = [...new Set(parsed.channels.map(normalizeChannel).filter((c): c is Channel => c !== null))];
  return { ...parsed, channels: channels.length ? channels : ["instagram", "facebook"] };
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
export async function generateCalendar(llm: LLMProvider, b: Business, s: Strategy, startDate: string, weeks: number, results = ""): Promise<NewCalendarEntry[]> {
  addDays(startDate, 0);
  // With results to go on, the weeks set their own pace; without them, the strategy's rate is the plan.
  const pace = results
    ? "Decide how many posts each week needs from the results below: more where engagement was strong, fewer where it was weak, at least 1 and at most 14 a week, and let the weeks differ from each other."
    : `About ${s.postsPerWeek} posts per week.`;
  const raw = await completeJson(llm, [
    { role: "system", content: `You plan a social media calendar. Return ONLY a JSON array of {day (0-${weeks * 7 - 1}), channel, pillar, topic}. ${pace} Use only the given channels and pillars.` },
    { role: "user", content: `Business: ${b.name} (${b.industry})\nCountry: ${b.country ?? "unknown"}\nDescription: ${b.description ?? "Not provided"}\nStrategy: ${JSON.stringify(s)}\nWeeks: ${weeks}${results ? `\nResults so far, best engagement first:\n${results}` : ""}` },
  ], planned);
  const pillars = new Set(s.pillars.map((p) => p.name));
  const channels = new Set(s.channels);
  const entries = raw
    .map((e) => ({ ...e, channel: normalizeChannel(e.channel) ?? e.channel.toLowerCase() }))
    .filter((e) => e.day >= 0 && e.day < weeks * 7 && pillars.has(e.pillar) && channels.has(e.channel))
    .slice(0, MAX_ENTRIES)
    .map((e) => ({ date: addDays(startDate, e.day), channel: e.channel, pillar: e.pillar, topic: e.topic }))
    .sort((a, b2) => a.date.localeCompare(b2.date));
  if (!entries.length) throw new Error("generation failed: no valid entries");
  return entries;
}
