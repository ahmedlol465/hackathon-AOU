import { z } from "zod";

const conditions = ["description", "evidence", "calibrated"] as const;
const id = z.string().min(1).max(100);
const score = z.number().min(1).max(5);
const dataset = z.object({
  calibrationParticipantIds: z.array(id).min(1),
  humanRatings: z.array(z.object({ participantId: id, postId: id, score }).strict()),
  syntheticRatings: z.array(z.object({ condition: z.enum(conditions), postId: id, score }).strict()),
}).strict();

function ranks(values: number[]) {
  const sorted = values.map((value, index) => ({ value, index })).sort((a, b) => a.value - b.value);
  const out = values.map(() => 0);
  for (let start = 0; start < sorted.length;) {
    let end = start + 1;
    while (end < sorted.length && sorted[end]!.value === sorted[start]!.value) end++;
    for (let i = start; i < end; i++) out[sorted[i]!.index] = (start + end + 1) / 2;
    start = end;
  }
  return out;
}
export function spearman(a: number[], b: number[]): number | null {
  if (a.length !== b.length || a.length < 2) return null;
  const x = ranks(a), y = ranks(b);
  const mean = (a.length + 1) / 2;
  const covariance = x.reduce((sum, v, i) => sum + (v - mean) * (y[i]! - mean), 0);
  const denominator = Math.sqrt(x.reduce((sum, v) => sum + (v - mean) ** 2, 0) * y.reduce((sum, v) => sum + (v - mean) ** 2, 0));
  return denominator ? covariance / denominator : null;
}
const average = (values: number[]) => values.reduce((a, b) => a + b, 0) / values.length;

/** Holdout-only pilot comparison. The bootstrap samples POSTS as paired clusters,
 * never individual ratings. It does not establish population-level validation. */
export function compareAudiences(input: unknown, samples = 1000) {
  const data = dataset.parse(input);
  const calibration = new Set(data.calibrationParticipantIds);
  const seen = new Set<string>();
  const humans = new Map<string, number[]>();
  for (const r of data.humanRatings) {
    if (calibration.has(r.participantId)) throw new Error("Calibration and evaluation participants must be separate");
    const key = JSON.stringify([r.participantId, r.postId]);
    if (seen.has(key)) throw new Error("Duplicate participant rating for a post");
    seen.add(key); humans.set(r.postId, [...(humans.get(r.postId) ?? []), r.score]);
  }
  const posts = [...humans.keys()].sort();
  if (posts.length < 8 || posts.some((p) => humans.get(p)!.length < 3)) throw new Error("Pilot needs at least 8 posts and 3 distinct holdout ratings per post");
  const predicted = Object.fromEntries(conditions.map((c) => [c, new Map<string, number>()])) as Record<typeof conditions[number], Map<string, number>>;
  for (const r of data.syntheticRatings) {
    if (predicted[r.condition].has(r.postId)) throw new Error("Duplicate condition/post aggregate");
    predicted[r.condition].set(r.postId, r.score);
  }
  for (const c of conditions) if (predicted[c].size !== posts.length || posts.some((p) => !predicted[c].has(p))) throw new Error("All three conditions must rate exactly the same holdout posts");
  const actual = posts.map((p) => average(humans.get(p)!));
  const vectors = Object.fromEntries(conditions.map((c) => [c, posts.map((p) => predicted[c].get(p)!)])) as Record<typeof conditions[number], number[]>;
  const results = Object.fromEntries(conditions.map((c) => [c, {
    spearman: spearman(actual, vectors[c]), meanAbsoluteError: average(actual.map((v, i) => Math.abs(v - vectors[c][i]!))),
  }]));
  let seed = 20261207;
  const random = () => { seed ^= seed << 13; seed ^= seed >>> 17; seed ^= seed << 5; return (seed >>> 0) / 4294967296; };
  const deltas = { evidenceVsDescription: [] as number[], calibratedVsEvidence: [] as number[] };
  for (let s = 0; s < samples; s++) {
    const indices = posts.map(() => Math.floor(random() * posts.length));
    const human = indices.map((i) => actual[i]!);
    const correlations = conditions.map((c) => spearman(human, indices.map((i) => vectors[c][i]!)));
    if (correlations[0] != null && correlations[1] != null) deltas.evidenceVsDescription.push(correlations[1] - correlations[0]);
    if (correlations[1] != null && correlations[2] != null) deltas.calibratedVsEvidence.push(correlations[2] - correlations[1]);
  }
  const intervals = Object.fromEntries(Object.entries(deltas).map(([key, values]) => {
    values.sort((a, b) => a - b);
    return [key, { validResamples: values.length, interval95: values.length >= samples * 0.8 ? [values[Math.floor(values.length * 0.025)], values[Math.min(values.length - 1, Math.floor(values.length * 0.975))]] : null }];
  }));
  return { posts: posts.length, holdoutParticipants: new Set(data.humanRatings.map((r) => r.participantId)).size,
    humanRatings: data.humanRatings.length, results, pairedPostBootstrap: intervals,
    interpretation: "Exploratory pilot only. Null correlation means constant ranks or insufficient variation. Bootstrap intervals condition on these participants and do not prove population validity. Do not tune on this holdout." };
}
