import type { AudienceEvidence, CalendarEntry, Post, PostMetrics, Strategy } from "@aou/shared";

/** A published post and the results the owner recorded for it. */
export interface Recorded { post: Post; metrics: PostMetrics }

/** A result is worth acting on only after the post has had a day in front of people. */
export const JUDGE_AFTER_MS = 24 * 60 * 60_000;
/** The hour a post the AI schedules goes out, in UTC. */
const POST_HOUR_UTC = 9;

export const engagement = (m: PostMetrics): number => m.likes + 2 * m.comments + 3 * m.shares + m.reach / 100;

const dayName = (iso: string) => new Date(`${iso}T00:00:00Z`).toLocaleDateString("en", { weekday: "long", timeZone: "UTC" });

/** The weekday whose posts engaged best so far, or null while nothing has been judged. */
export function bestWeekday(recorded: Recorded[], now: Date): number | null {
  const judged = recorded.filter((r) => r.post.publishedAt && now.getTime() - Date.parse(r.post.publishedAt) >= JUDGE_AFTER_MS);
  if (!judged.length) return null;
  const totals = new Map<number, { score: number; count: number }>();
  for (const { post, metrics } of judged) {
    const weekday = new Date(post.publishedAt!).getUTCDay();
    const seen = totals.get(weekday) ?? { score: 0, count: 0 };
    totals.set(weekday, { score: seen.score + engagement(metrics), count: seen.count + 1 });
  }
  return [...totals.entries()].sort((a, b) => b[1].score / b[1].count - a[1].score / a[1].count)[0]![0];
}

export interface Slot {
  date: string;
  channel: string;
  pillar: string;
  topic: string;
  /** The calendar entry this slot came from, when it came from the plan. */
  entryId: string | null;
}

export interface Observation {
  /** The plan entry to fill, or a slot picked from the recorded results. */
  slot: Slot;
  /** What the app itself recorded, worded for the generation agents. */
  evidence: AudienceEvidence[];
  /** How many published posts are past their 24-hour check, and how many are still too new. */
  judged: number;
  pending: number;
  /** Plain-language note for the owner about where the slot came from. */
  summary: string;
}

const atNine = (date: string) => `${date}T${String(POST_HOUR_UTC).padStart(2, "0")}:00:00.000Z`;
const isoDay = (d: Date) => d.toISOString().slice(0, 10);

/** The next day at the posting hour that is still far enough ahead to schedule. */
function earliestDay(now: Date): string {
  const today = isoDay(now);
  return Date.parse(atNine(today)) - now.getTime() >= 30 * 60_000 ? today : isoDay(new Date(now.getTime() + 86_400_000));
}

/** The first weekday on or after `from` that equals `weekday`. */
function nextWeekday(from: string, weekday: number): string {
  const d = new Date(`${from}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + ((weekday - d.getUTCDay() + 7) % 7));
  return isoDay(d);
}

export function nextSlot(calendar: CalendarEntry[], recorded: Recorded[], strategy: Strategy, now: Date): Slot {
  const from = earliestDay(now);
  const planned = calendar
    .filter((e) => !e.usedByPostId && e.date >= from)
    .sort((a, b) => a.date.localeCompare(b.date))[0];
  if (planned) return { date: planned.date, channel: planned.channel, pillar: planned.pillar, topic: planned.topic, entryId: planned.id };
  const weekday = bestWeekday(recorded, now);
  const date = weekday === null ? from : nextWeekday(from, weekday);
  const pillar = strategy.pillars[0]!.name;
  return { date, channel: strategy.channels[0]!, pillar, topic: `${pillar}: what the last results did not cover yet`, entryId: null };
}

/**
 * What the AI looks at before writing: the plan's next open day, the results the owner
 * recorded for earlier posts, and which posts are past their 24-hour check. Nothing here
 * comes from an external insights API - only from what the app itself recorded.
 */
export function observe(input: { calendar: CalendarEntry[]; recorded: Recorded[]; strategy: Strategy; now: Date }): Observation {
  const { calendar, recorded, strategy, now } = input;
  const slot = nextSlot(calendar, recorded, strategy, now);
  const judged = recorded.filter((r) => r.post.publishedAt && now.getTime() - Date.parse(r.post.publishedAt) >= JUDGE_AFTER_MS);
  const pending = recorded.filter((r) => r.post.publishedAt && now.getTime() - Date.parse(r.post.publishedAt) < JUDGE_AFTER_MS);
  const evidence: AudienceEvidence[] = judged.map(({ post, metrics }) => ({
    id: `recorded-${post.id}`,
    url: `app://posts/${post.id}`,
    observedAt: metrics.recordedAt,
    observation: `Recorded in this app: "${post.content?.headline ?? post.request}" on ${post.channel ?? "the default channel"}, published ${post.publishedAt!.slice(0, 10)} (${dayName(post.publishedAt!.slice(0, 10))}). Reach ${metrics.reach}, likes ${metrics.likes}, comments ${metrics.comments}, shares ${metrics.shares}.${metrics.notes ? ` Owner note: ${metrics.notes}.` : ""}`,
  }));
  const pendingNote = pending.length
    ? ` ${pending.length} ${pending.length === 1 ? "post" : "posts"} published in the last day ${pending.length === 1 ? "is" : "are"} not judged yet; ${pending.length === 1 ? "its result is" : "their results are"} left out.`
    : "";
  const summary = slot.entryId
    ? `Next open day in your plan: ${slot.date} (${dayName(slot.date)}), ${slot.channel}, "${slot.topic}".`
    : `No open day left in the plan, so the AI picked ${slot.date} (${dayName(slot.date)})${bestWeekday(recorded, now) === null ? "" : " from the day that engaged best so far"}.`;
  return { slot, evidence, judged: judged.length, pending: pending.length, summary: `${summary}${pendingNote}` };
}
