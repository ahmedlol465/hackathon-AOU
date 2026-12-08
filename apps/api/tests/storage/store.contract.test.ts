import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { beforeAll, describe, expect, it } from "vitest";
import { migrate } from "../../src/storage/postgres/migrate.js";
import { PgStore } from "../../src/storage/postgres/pg-store.js";
import { MemoryStore, type Store } from "../../src/storage/index.js";

const profile = { summary: "s", audience: "a", tone: ["warm"], valueProps: ["v"], competitors: [], goals: ["g"], colors: [] };

const makers: [string, () => Promise<Store>][] = [
  ["MemoryStore", async () => new MemoryStore()],
  ["PgStore (PGlite)", async () => {
    const pg = new PGlite();
    await migrate({ exec: (s) => pg.exec(s), names: async () => (await pg.query<{ name: string }>("SELECT name FROM _migrations")).rows.map((r) => r.name) }, ["0002_vector.sql"]);
    return new PgStore(drizzle(pg));
  }],
];

describe.each(makers)("Store contract: %s", (_n, make) => {
  let s: Store;
  beforeAll(async () => { s = await make(); }, 60_000);

  it("users: unique email, case-insensitive", async () => {
    expect(await s.createUser({ email: "A@x.com", name: "A", passwordHash: "h" })).not.toBeNull();
    expect(await s.createUser({ email: "a@X.com", name: "B", passwordHash: "h" })).toBeNull();
    expect((await s.findUserByEmail("a@x.COM"))?.name).toBe("A");
    expect(await s.findUserByEmail("none@x.com")).toBeNull();
  });

  it("businesses, sessions, profile roundtrip", async () => {
    const u = (await s.findUserByEmail("a@x.com"))!;
    const other = (await s.createUser({ email: "o@x.com", name: "O", passwordHash: "h" }))!;
    const b = await s.createBusiness(u.id, { name: "Cafe", industry: "food", country: "EG" });
    expect(b.country).toBe("EG");
    expect((await s.listBusinesses(u.id)).map((x) => x.id)).toEqual([b.id]);
    expect(await s.listBusinesses(other.id)).toEqual([]);
    expect((await s.getBusiness(b.id))?.name).toBe("Cafe");

    const sess = await s.createSession(b.id, [{ role: "assistant", content: "q1", source: "guided", topic: "audience" }]);
    await s.saveSession(sess.id, [...sess.transcript, { role: "user", content: "x" }], "done");
    const back = (await s.getSession(sess.id))!;
    expect(back.status).toBe("done");
    expect(back.transcript).toHaveLength(2);
    expect(back.transcript[0]).toMatchObject({ source: "guided", topic: "audience" });

    expect(await s.getProfile(b.id)).toBeNull();
    await s.saveProfile(b.id, profile);
    await s.saveProfile(b.id, { ...profile, summary: "s2" });
    expect((await s.getProfile(b.id))?.summary).toBe("s2");
  });

  it("strategy and calendar", async () => {
    const u = (await s.findUserByEmail("a@x.com"))!;
    const b = await s.createBusiness(u.id, { name: "Shop", industry: "retail" });
    const strat = { positioning: "p", pillars: [{ name: "Tips", description: "d" }], channels: ["instagram"], postsPerWeek: 3, kpis: ["reach"] };
    expect(await s.getStrategy(b.id)).toBeNull();
    await s.saveStrategy(b.id, strat, "draft");
    await s.saveStrategy(b.id, strat, "approved");
    expect((await s.getStrategy(b.id))?.status).toBe("approved");

    const made = await s.replaceCalendar(b.id, [
      { date: "2026-12-10", channel: "instagram", pillar: "Tips", topic: "b" },
      { date: "2026-12-03", channel: "instagram", pillar: "Tips", topic: "a" },
    ]);
    expect(made.map((e) => e.topic)).toEqual(["a", "b"]);
    expect(made.every((e) => e.status === "draft")).toBe(true);
    const upd = await s.updateEntry(made[0]!.id, { topic: "a2" });
    expect(upd?.topic).toBe("a2");
    expect(upd?.date).toBe("2026-12-03");
    expect((await s.getEntry(made[1]!.id))?.topic).toBe("b");
    expect(await s.approveCalendar(b.id)).toBe(2);
    expect(await s.approveCalendar(b.id)).toBe(0);
    expect((await s.replaceCalendar(b.id, [])).length).toBe(0);
  });

  it("posts", async () => {
    const u = (await s.findUserByEmail("a@x.com"))!;
    const b = await s.createBusiness(u.id, { name: "P", industry: "x" });
    const p = await s.createPost(b.id, "write about X", null);
    expect(p.status).toBe("queued");
    expect(p.publishAt).toBeNull();
    const later = await s.createPost(b.id, "write about Y", "instagram", "2027-01-05T18:30:00.000Z");
    expect(later.channel).toBe("instagram");
    expect(later.publishAt).toBe("2027-01-05T18:30:00.000Z");
    await s.updatePost(p.id, { status: "draft_ready", research: "r", content: { headline: "h", body: "b", hashtags: [], imagePrompt: "i" } });
    const got = (await s.getPost(p.id))!;
    expect(got.status).toBe("draft_ready");
    expect(got.content?.headline).toBe("h");
    await s.updatePost(p.id, { status: "failed", error: "boom" });
    expect((await s.getPost(p.id))?.content?.headline).toBe("h");
    expect((await s.listPosts(b.id)).map((x) => x.id)).toEqual([p.id, later.id]);
    expect(await s.getPost("00000000-0000-0000-0000-000000000000")).toBeNull();
  });

  it("generation runs: exclusive leases, fenced checkpoints, history and retry", async () => {
    const u = (await s.findUserByEmail("a@x.com"))!;
    const b = await s.createBusiness(u.id, { name: "Runs", industry: "food" });
    const p = await s.createPostGeneration({ businessId: b.id, request: "new menu", channel: null, publishAt: null, evidence: [] });
    const first = (await s.listGenerations(p.id))[0]!;
    expect(await s.createGeneration(p.id, "duplicate", [])).toBeNull();
    expect(await s.recoverableGenerationPosts()).toContain(p.id);
    const claimed = (await s.claimGeneration(p.id, "worker-a"))!;
    expect(claimed.id).toBe(first.id);
    expect(await s.claimGeneration(p.id, "worker-b")).toBeNull();
    expect(await s.recoverableGenerationPosts()).not.toContain(p.id);
    expect(await s.renewGeneration(first.id, "worker-b")).toBe(false);
    expect(await s.renewGeneration(first.id, "worker-a")).toBe(true);
    expect(await s.saveGeneration(claimed, "worker-b", { status: "failed" })).toBe(false);
    expect((await s.getPost(p.id))!.status).toBe("queued");
    const failed = { ...claimed, status: "failed" as const, next: "culture" as const, market: "saved research", error: "provider down" };
    expect(await s.saveGeneration(failed, "worker-a", { status: "failed", error: failed.error })).toBe(true);
    expect(await s.retryGeneration(p.id)).toBe(true);
    const resumed = (await s.claimGeneration(p.id, "worker-b"))!;
    expect(resumed.market).toBe("saved research"); expect(resumed.next).toBe("culture");
    expect(await s.saveGeneration(claimed, "worker-a")).toBe(false);
    expect(await s.saveGeneration({ ...resumed, status: "completed" }, "worker-b", { status: "draft_ready" })).toBe(true);
    const image = await s.createImage(p.id, "old content", "image/png", Buffer.from([1]));
    await s.setImageStatus(image.id, "approved");
    const second = (await s.createGeneration(p.id, "Change the hook", []))!;
    expect((await s.getImage(image.id))!.image.status).toBe("rejected");
    expect(second.id).not.toBe(first.id);
    const history = await s.listGenerations(p.id);
    expect(history.map((r) => r.status)).toEqual(["completed", "queued"]);
    expect(history[1]!.feedback).toBe("Change the hook");
    history[0]!.market = "tampered";
    expect((await s.listGenerations(p.id))[0]!.market).toBe("saved research");
  });

  it("images", async () => {
    const u = (await s.findUserByEmail("a@x.com"))!;
    const b = await s.createBusiness(u.id, { name: "I", industry: "x" });
    const p = await s.createPost(b.id, "req", null);
    const img = await s.createImage(p.id, "pr", "image/png", Buffer.from([1, 2, 3, 255]));
    const got = (await s.getImage(img.id))!;
    expect([...got.data]).toEqual([1, 2, 3, 255]);
    expect(got.image.status).toBe("draft");
    await s.setImageStatus(img.id, "approved");
    expect((await s.listImages(p.id)).map((x) => x.status)).toEqual(["approved"]);
    expect(await s.getImage("00000000-0000-0000-0000-000000000000")).toBeNull();
    await s.updateImageData(img.id, Buffer.from([9, 9]));
    expect([...(await s.getImage(img.id))!.data]).toEqual([9, 9]);
    await s.updateImageData("00000000-0000-0000-0000-000000000000", Buffer.from([1])); // no-op, no throw
  });

  it("scheduled publishing queue: only due approved posts, one claim at a time", async () => {
    const u = (await s.findUserByEmail("a@x.com"))!;
    const b = await s.createBusiness(u.id, { name: "Scheduler", industry: "food" });
    const due = await s.createPost(b.id, "due", "instagram", "2026-12-07T09:00:00.000Z");
    const future = await s.createPost(b.id, "future", "instagram", "2027-01-01T00:00:00.000Z");
    const draft = await s.createPost(b.id, "draft", "instagram", "2026-12-07T09:00:00.000Z");
    const unscheduled = await s.createPost(b.id, "unscheduled", "instagram", null);
    await s.updatePost(due.id, { status: "approved" });
    await s.updatePost(future.id, { status: "approved" });
    await s.updatePost(draft.id, { status: "draft_ready" });
    await s.updatePost(unscheduled.id, { status: "approved" });

    const now = "2026-12-08T00:00:00.000Z";
    const claim = (claimId: string, extra = {}) => s.claimDuePosts({ claimId, now, ...extra });
    expect((await claim("sweep-a")).map((p) => p.id)).toEqual([due.id]);
    // The same post is not handed to a second sweep while the first still holds it.
    expect(await claim("sweep-b")).toEqual([]);
    // A claim left behind by a dead process expires and the post becomes available again.
    expect((await claim("sweep-c", { claimTtlMs: 0 })).map((p) => p.id)).toEqual([due.id]);
    await s.releasePostClaim(due.id, "sweep-c");
    expect((await claim("sweep-d")).map((p) => p.id)).toEqual([due.id]);

    expect(await s.bumpPublishAttempts(due.id)).toBe(1);
    expect(await s.bumpPublishAttempts(due.id)).toBe(2);
    expect(await claim("sweep-e", { maxAttempts: 2 })).toEqual([]);
    expect((await claim("sweep-f", { maxAttempts: 3 })).map((p) => p.id)).toEqual([due.id]);
    expect(await s.bumpPublishAttempts(due.id)).toBe(3);
    expect(await claim("sweep-g")).toEqual([]);
  });

  it("rate limit counters are shared state, counted per key and window", async () => {
    const first = await s.hitRateLimit("login:1.2.3.4", 60_000, "2026-12-07T09:00:00.000Z");
    expect(first).toEqual({ count: 1, resetAt: "2026-12-07T09:01:00.000Z" });
    expect((await s.hitRateLimit("login:1.2.3.4", 60_000, "2026-12-07T09:00:30.000Z")).count).toBe(2);
    // Another limiter (its name is part of the key) and another client start at one.
    expect((await s.hitRateLimit("register:1.2.3.4", 60_000, "2026-12-07T09:00:30.000Z")).count).toBe(1);
    expect((await s.hitRateLimit("login:5.6.7.8", 60_000, "2026-12-07T09:00:30.000Z")).count).toBe(1);
    // The window ends and the count starts again from one.
    expect(await s.hitRateLimit("login:1.2.3.4", 60_000, "2026-12-07T09:01:00.000Z")).toEqual({ count: 1, resetAt: "2026-12-07T09:02:00.000Z" });
  });

  it("llm usage: logged per business and only visible to its owner", async () => {
    const u = (await s.findUserByEmail("a@x.com"))!;
    const other = (await s.createUser({ email: "usage@x.com", name: "U", passwordHash: "h" }))!;
    const mine = await s.createBusiness(u.id, { name: "Mine", industry: "food" });
    const theirs = await s.createBusiness(other.id, { name: "Theirs", industry: "food" });
    const record = (n: number, businessId: string, ok = true) => ({
      at: new Date(2026, 0, n).toISOString(), model: "m", promptTokens: n, completionTokens: null, latencyMs: n, ok, error: ok ? null : "boom", businessId,
    });
    await s.logUsage(record(1, mine.id));
    await s.logUsage(record(2, mine.id, false));
    await s.logUsage(record(3, theirs.id));

    const mineRows = await s.listUsage(u.id);
    expect(mineRows.map((r) => r.businessId)).toEqual([mine.id, mine.id]);
    expect(mineRows[0]!.at).toBe(new Date(2026, 0, 2).toISOString()); // newest first
    expect((await s.listUsage(u.id, { businessId: mine.id })).length).toBe(2);
    // Another owner's usage is not in the answer, and an unattributed call belongs to nobody.
    expect((await s.listUsage(other.id)).map((r) => r.businessId)).toEqual([theirs.id]);
    expect(await s.listUsage(u.id, { businessId: theirs.id })).toEqual([]);
  });

  it("post publishing fields: publishedAt + externalUrl roundtrip", async () => {
    const u = (await s.findUserByEmail("a@x.com"))!;
    const b = await s.createBusiness(u.id, { name: "P", industry: "x" });
    const p = await s.createPost(b.id, "req", "instagram");
    expect(p.publishedAt).toBeNull();
    const at = new Date().toISOString();
    await s.updatePost(p.id, { status: "published", publishedAt: at, externalUrl: "https://facebook.com/1" });
    const got = (await s.getPost(p.id))!;
    expect(got.status).toBe("published");
    expect(got.externalUrl).toBe("https://facebook.com/1");
    expect(new Date(got.publishedAt!).getTime()).toBeCloseTo(new Date(at).getTime(), -3);
  });

  it("metrics: upsert roundtrip, topPosts ranks engagement and needs published", async () => {
    const u = (await s.findUserByEmail("a@x.com"))!;
    const b = await s.createBusiness(u.id, { name: "M", industry: "x" });
    const p1 = await s.createPost(b.id, "one", null);
    const p2 = await s.createPost(b.id, "two", null);
    await s.saveMetrics(p1.id, b.id, { reach: 100, likes: 10, comments: 0, shares: 0 });
    expect((await s.getMetrics(p1.id))!.reach).toBe(100);
    await s.saveMetrics(p1.id, b.id, { reach: 100, likes: 10, comments: 0, shares: 0 });
    expect((await s.getMetrics(p1.id))!.reach).toBe(100);
    await s.saveMetrics(p2.id, b.id, { reach: 0, likes: 0, comments: 0, shares: 4 });
    expect(await s.getMetrics("00000000-0000-0000-0000-000000000000")).toBeNull();
    expect(await s.topPosts(b.id)).toEqual([]); // nothing published yet
    await s.updatePost(p1.id, { status: "published" });
    await s.updatePost(p2.id, { status: "published" });
    expect((await s.topPosts(b.id)).map((t) => t.post.id)).toEqual([p2.id, p1.id]); // shares outweigh likes
  });

  it("embeddings: saved per business, similarEmbeddings ranks by cosine and isolates businesses", async () => {
    const u = (await s.findUserByEmail("a@x.com"))!;
    const b1 = await s.createBusiness(u.id, { name: "E1", industry: "x" });
    const b2 = await s.createBusiness(u.id, { name: "E2", industry: "x" });
    await s.saveEmbedding(b1.id, "post", "p-close", [1, 0.1]);
    await s.saveEmbedding(b1.id, "post", "p-far", [0, 1]);
    await s.saveEmbedding(b2.id, "post", "p-other", [1, 0]);
    const hits = await s.similarEmbeddings(b1.id, [1, 0]);
    expect(hits.map((h) => h.refId)).toEqual(["p-close", "p-far"]); // no b2 rows, best first
    expect(hits[0]!.similarity).toBeGreaterThan(hits[1]!.similarity);
    expect((await s.similarEmbeddings(b1.id, [1, 0], 1)).map((h) => h.refId)).toEqual(["p-close"]);
  });

  it("graph and intake roundtrip", async () => {
    const u = (await s.findUserByEmail("a@x.com"))!;
    const b = await s.createBusiness(u.id, { name: "G", industry: "food", intake: { offerings: "latte", tone: "warm" } });
    expect((await s.getBusiness(b.id))?.intake).toEqual({ offerings: "latte", tone: "warm" });
    expect(await s.getGraph(b.id)).toBeNull();
    const a = "11111111-1111-4111-8111-111111111111", c = "22222222-2222-4222-8222-222222222222";
    await s.saveGraph(b.id, { nodes: [{ id: a, type: "business", label: "G" }, { id: c, type: "product", label: "latte" }], edges: [{ from: a, to: c, relation: "sells" }] });
    expect((await s.getGraph(b.id))?.edges).toEqual([{ from: a, to: c, relation: "sells" }]);
    await s.saveGraph(b.id, { nodes: [{ id: a, type: "business", label: "G2" }], edges: [] });
    expect((await s.getGraph(b.id))?.nodes).toHaveLength(1);
  });
});
