import { randomUUID } from "node:crypto";
import { postAllows, POST_STATUSES } from "@aou/shared";
import type { AudienceEvidence, GenerationRun } from "@aou/shared";
import { ATTEMPTS_ERROR, newGeneration, STALLED_ERROR, type PostPatch } from "../../modules/posts/ai/generation/repository.js";
import { generationRuns } from "./schema.js";
import { and, asc, desc, eq, gt, inArray, isNotNull, isNull, lt, lte, ne, or, sql } from "drizzle-orm";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import type { ApprovalStatus, BusinessGraph, Business, BusinessInput, BrandProfile, CalendarEntry, ChatTurn, EntryPatch, InterviewSession, NewCalendarEntry, Post, PersonaNote, PostContent, PostImage, PostMetrics, PostMetricsInput, Strategy, StoredStrategy } from "@aou/shared";
import type { AuthTokenKind, NewMetaConnection, NewAuthToken, PublishClaim, Store, StoredMetaConnection, User } from "../index.js";
import { cosineSimilarity } from "../../providers/embeddings.js";
import type { StoredEmbedding } from "../index.js";
import { authTokens, metaConnections, rateLimitCounters, brandProfiles, businesses, graphEdges, graphNodes, calendarEntries, contentEmbeddings, interviewSessions, llmUsage, postImages, postMetrics, posts, strategies, users } from "./schema.js";
import type { UsageRecord } from "../../providers/llm.js";

type DB = PgDatabase<PgQueryResultHKT>;
type BizRow = typeof businesses.$inferSelect;
const toBiz = (r: BizRow): Business => ({
  id: r.id, ownerId: r.ownerId, name: r.name, industry: r.industry,
  ...(r.website ? { website: r.website } : {}),
  ...(r.country ? { country: r.country } : {}),
  ...(r.description ? { description: r.description } : {}),
  ...(r.intake ? { intake: r.intake as Business["intake"] } : {}),
  autoPublish: r.autoPublish,
  createdAt: r.createdAt.toISOString(),
});
const toSession = (r: typeof interviewSessions.$inferSelect): InterviewSession => ({
  id: r.id, businessId: r.businessId, status: r.status === "done" ? "done" : "active",
  transcript: r.transcript as ChatTurn[],
});

/** A post patch as a database update: the three date columns arrive as ISO strings. */
/** Statuses a missed scheduled post may come from; anything else is not a publishable draft. */
const MISSED_STATUSES = ["approved", "draft_ready"];

const postSet = (patch: PostPatch) => {
  const { publishedAt, publishAt, missedAt, ...rest } = patch;
  return {
    ...rest,
    ...(publishedAt !== undefined ? { publishedAt: publishedAt ? new Date(publishedAt) : null } : {}),
    ...(publishAt !== undefined ? { publishAt: publishAt ? new Date(publishAt) : null } : {}),
    ...(missedAt !== undefined ? { missedAt: missedAt ? new Date(missedAt) : null } : {}),
  };
};

const toEntry = (r: typeof calendarEntries.$inferSelect): CalendarEntry => ({
  id: r.id, businessId: r.businessId, date: r.date, channel: r.channel, pillar: r.pillar, topic: r.topic,
  status: r.status === "approved" ? "approved" : "draft",
  usedByPostId: r.usedByPostId ?? null,
});

const toPost = (r: typeof posts.$inferSelect): Post => ({
  id: r.id, businessId: r.businessId, request: r.request, channel: r.channel,
  status: POST_STATUSES.find((s) => s === r.status) ?? "failed",
  research: r.research, content: (r.content as PostContent | null) ?? null,
  firstDraft: (r.firstDraft as PostContent | null) ?? null,
  personaNotes: (r.personaNotes as PersonaNote[] | null) ?? null, error: r.error,
  publishedAt: r.publishedAt ? r.publishedAt.toISOString() : null,
  publishAt: r.publishAt ? r.publishAt.toISOString() : null, externalUrl: r.externalUrl,
  missedAt: r.missedAt ? r.missedAt.toISOString() : null,
});

export class PgStore implements Store {
  constructor(private db: DB) {}
  async createPostGeneration(input: { businessId: string; request: string; channel: string | null; publishAt: string | null; evidence: AudienceEvidence[] }) {
    return this.db.transaction(async (tx) => {
      const [post] = await tx.insert(posts).values({ id: randomUUID(), businessId: input.businessId,
        request: input.request, channel: input.channel, publishAt: input.publishAt ? new Date(input.publishAt) : null }).returning();
      const run = newGeneration(post!.id, "", input.evidence);
      await tx.insert(generationRuns).values({ id: run.id, postId: post!.id, status: run.status, data: run });
      return toPost(post!);
    });
  }
  async recoverableGenerationPosts() {
    const rows = await this.db.select({ postId: generationRuns.postId }).from(generationRuns)
      .where(sql`(${generationRuns.status} = 'queued' AND (${generationRuns.data}->>'retryAt' IS NULL OR (${generationRuns.data}->>'retryAt')::timestamptz <= now())) OR (${generationRuns.status} = 'running' AND ${generationRuns.leaseUntil} <= now())`);
    return rows.map((r) => r.postId);
  }
  async failStalledGenerations(staleMs: number) {
    const rows = await this.db.update(generationRuns)
      .set({ status: "failed", leaseOwner: null, leaseUntil: null, data: sql`${generationRuns.data} || ${JSON.stringify({ status: "failed", error: STALLED_ERROR })}::jsonb` })
      .where(and(eq(generationRuns.status, "running"), sql`${generationRuns.leaseUntil} <= now() - (${staleMs}::text || ' milliseconds')::interval`))
      .returning({ postId: generationRuns.postId });
    for (const row of rows) await this.db.update(posts).set({ status: "failed", error: STALLED_ERROR }).where(eq(posts.id, row.postId));
    return rows.length;
  }
  async failExhaustedGenerations(maxAttempts: number) {
    const spent = sql`COALESCE((${generationRuns.data}->>'attempts')::int, 0) >= ${maxAttempts}`;
    const rows = await this.db.update(generationRuns)
      .set({ status: "failed", leaseOwner: null, leaseUntil: null, data: sql`${generationRuns.data} || ${JSON.stringify({ status: "failed", error: ATTEMPTS_ERROR })}::jsonb` })
      .where(and(inArray(generationRuns.status, ["queued", "running"]), spent, sql`(${generationRuns.data}->>'retryAt' IS NULL OR (${generationRuns.data}->>'retryAt')::timestamptz <= now())`))
      .returning({ postId: generationRuns.postId });
    for (const row of rows) await this.db.update(posts).set({ status: "failed", error: ATTEMPTS_ERROR }).where(eq(posts.id, row.postId));
    return rows.length;
  }
  async createGeneration(postId: string, feedback: string, evidence: AudienceEvidence[]) {
    return this.db.transaction(async (tx) => {
      const [post] = await tx.select().from(posts).where(eq(posts.id, postId)).for("update");
      if (!post || !postAllows(post.status, "start_generation")) return null;
      const run = newGeneration(postId, feedback, evidence);
      const [made] = await tx.insert(generationRuns).values({ id: run.id, postId, status: run.status, data: run })
        .onConflictDoNothing().returning();
      if (!made) return null;
      await tx.update(postImages).set({ status: "rejected" }).where(eq(postImages.postId, postId));
      await tx.update(posts).set({ status: "queued", error: null }).where(eq(posts.id, postId));
      return run;
    });
  }
  async listGenerations(postId: string): Promise<GenerationRun[]> {
    const rows = await this.db.select().from(generationRuns).where(eq(generationRuns.postId, postId)).orderBy(asc(generationRuns.createdAt));
    return rows.map((r) => ({ ...r.data, status: r.status as GenerationRun["status"] }));
  }
  async retryGeneration(postId: string) {
    return this.db.transaction(async (tx) => {
      const [post] = await tx.select().from(posts).where(eq(posts.id, postId)).for("update");
      if (!post || !postAllows(post.status, "retry")) return false;
      const [r] = await tx.update(generationRuns).set({ status: "queued", leaseOwner: null, leaseUntil: null,
        data: sql`${generationRuns.data} - 'attempts'` })
        .where(and(eq(generationRuns.postId, postId), eq(generationRuns.status, "failed"))).returning();
      if (!r) return false;
      await tx.update(posts).set({ status: "queued", error: null }).where(eq(posts.id, postId));
      return true;
    });
  }
  async claimGeneration(postId: string, owner: string): Promise<GenerationRun | null> {
    const [r] = await this.db.update(generationRuns).set({ status: "running", leaseOwner: owner, leaseUntil: sql`now() + interval '60 seconds'`,
      data: sql`(${generationRuns.data} - 'retryAt') || jsonb_build_object('attempts', COALESCE((${generationRuns.data}->>'attempts')::int, 0) + 1)` })
      .where(and(eq(generationRuns.postId, postId), sql`${generationRuns.status} IN ('queued', 'running', 'failed')`,
        sql`(${generationRuns.leaseUntil} IS NULL OR ${generationRuns.leaseUntil} <= now())`,
        sql`(${generationRuns.data}->>'retryAt' IS NULL OR (${generationRuns.data}->>'retryAt')::timestamptz <= now())`)).returning();
    return r ? { ...r.data, status: "running", error: null } : null;
  }
  async renewGeneration(id: string, owner: string) {
    const rows = await this.db.update(generationRuns).set({ leaseUntil: sql`now() + interval '60 seconds'` })
      .where(and(eq(generationRuns.id, id), eq(generationRuns.leaseOwner, owner), sql`${generationRuns.leaseUntil} > now()`)).returning({ id: generationRuns.id });
    return rows.length > 0;
  }
  async deferGeneration(run: GenerationRun, owner: string, patch?: PostPatch) {
    return this.db.transaction(async (tx) => {
      await tx.select({ id: posts.id }).from(posts).where(eq(posts.id, run.postId)).for("update");
      const data = sql`(${JSON.stringify({ ...run, status: "queued" })}::jsonb || jsonb_build_object('attempts', GREATEST(0, COALESCE((${generationRuns.data}->>'attempts')::int, 1) - 1)))`;
      const [r] = await tx.update(generationRuns).set({ data, status: "queued", leaseOwner: null, leaseUntil: null })
        .where(and(eq(generationRuns.id, run.id), eq(generationRuns.leaseOwner, owner), sql`${generationRuns.leaseUntil} > now()`)).returning({ id: generationRuns.id });
      if (!r) return false;
      if (patch) await tx.update(posts).set(postSet(patch)).where(eq(posts.id, run.postId));
      return true;
    });
  }
  async saveGeneration(run: GenerationRun, owner: string, patch?: PostPatch) {
    return this.db.transaction(async (tx) => {
      // Same lock order as create/retry to avoid deadlocks.
      await tx.select({ id: posts.id }).from(posts).where(eq(posts.id, run.postId)).for("update");
      const [r] = await tx.update(generationRuns).set({ data: run, status: run.status,
        ...(run.status !== "running" ? { leaseOwner: null, leaseUntil: null } : {}) })
        .where(and(eq(generationRuns.id, run.id), eq(generationRuns.leaseOwner, owner), sql`${generationRuns.leaseUntil} > now()`)).returning({ id: generationRuns.id });
      if (!r) return false;
      if (patch) await tx.update(posts).set(postSet(patch)).where(eq(posts.id, run.postId));
      return true;
    });
  }
  async createUser(u: Omit<User, "id">) {
    const email = u.email.toLowerCase();
    const id = randomUUID();
    const rows = await this.db.insert(users).values({ id, email, name: u.name, passwordHash: u.passwordHash })
      .onConflictDoNothing().returning();
    return rows[0] ? { id, email, name: u.name, passwordHash: u.passwordHash } : null;
  }
  async findUserByEmail(email: string) {
    const r = (await this.db.select().from(users).where(eq(users.email, email.toLowerCase())))[0];
    return r ? { id: r.id, email: r.email, name: r.name, passwordHash: r.passwordHash } : null;
  }
  async getUser(id: string) {
    const r = (await this.db.select().from(users).where(eq(users.id, id)))[0];
    return r ? { id: r.id, email: r.email, name: r.name, passwordHash: r.passwordHash } : null;
  }
  async updatePassword(userId: string, passwordHash: string) {
    await this.db.update(users).set({ passwordHash }).where(eq(users.id, userId));
  }
  async createAuthToken(token: NewAuthToken) {
    await this.db.insert(authTokens).values({ id: token.id, userId: token.userId, kind: token.kind, tokenHash: token.tokenHash, expiresAt: new Date(token.expiresAt) });
  }
  async consumeAuthToken(tokenHash: string, kind: AuthTokenKind, now: string) {
    // One statement: the row is only taken when it is unused and still valid, so two
    // concurrent redemptions of the same link cannot both succeed.
    const [row] = await this.db.update(authTokens).set({ usedAt: new Date(now) })
      .where(and(eq(authTokens.tokenHash, tokenHash), eq(authTokens.kind, kind), isNull(authTokens.usedAt), gt(authTokens.expiresAt, new Date(now))))
      .returning({ userId: authTokens.userId });
    return row?.userId ?? null;
  }
  async deleteAuthTokens(userId: string, kind: AuthTokenKind) {
    await this.db.delete(authTokens).where(and(eq(authTokens.userId, userId), eq(authTokens.kind, kind)));
  }
  private toConnection(r: typeof metaConnections.$inferSelect): StoredMetaConnection {
    return {
      id: r.id, userId: r.userId, pageId: r.pageId, pageName: r.pageName,
      igUserId: r.igUserId, igUsername: r.igUsername, businessId: r.businessId,
      sealedToken: r.sealedToken, createdAt: r.createdAt.toISOString(),
    };
  }
  async saveMetaConnection(input: NewMetaConnection) {
    // The page link survives a reconnect: re-authorising must not silently unpick the business.
    const [row] = await this.db.insert(metaConnections).values({ id: randomUUID(), ...input })
      .onConflictDoUpdate({
        target: [metaConnections.userId, metaConnections.pageId],
        set: { pageName: input.pageName, igUserId: input.igUserId, igUsername: input.igUsername, sealedToken: input.sealedToken },
      }).returning();
    return this.toConnection(row!);
  }
  async listMetaConnections(userId: string) {
    return (await this.db.select().from(metaConnections).where(eq(metaConnections.userId, userId)).orderBy(asc(metaConnections.createdAt))).map((r) => this.toConnection(r));
  }
  async getMetaConnection(id: string) {
    const r = (await this.db.select().from(metaConnections).where(eq(metaConnections.id, id)))[0];
    return r ? this.toConnection(r) : null;
  }
  async attachMetaConnection(id: string, businessId: string | null) {
    await this.db.update(metaConnections).set({ businessId }).where(eq(metaConnections.id, id));
  }
  async deleteMetaConnection(id: string) {
    await this.db.delete(metaConnections).where(eq(metaConnections.id, id));
  }
  async findBusinessConnection(businessId: string, channel: "facebook" | "instagram") {
    const rows = await this.db.select().from(metaConnections)
      .where(and(eq(metaConnections.businessId, businessId), channel === "instagram" ? isNotNull(metaConnections.igUserId) : sql`true`))
      .orderBy(asc(metaConnections.createdAt)).limit(1);
    return rows[0] ? this.toConnection(rows[0]) : null;
  }
  async hitRateLimit(key: string, windowMs: number, now: string) {
    const at = new Date(now);
    const resetAt = new Date(at.getTime() + windowMs);
    // One upsert: the increment happens inside the row lock, so parallel requests from the
    // same client cannot both read the old count.
    const [row] = await this.db.insert(rateLimitCounters).values({ key, count: 1, resetAt })
      .onConflictDoUpdate({
        target: rateLimitCounters.key,
        set: {
          count: sql`case when ${rateLimitCounters.resetAt} <= ${at} then 1 else ${rateLimitCounters.count} + 1 end`,
          resetAt: sql`case when ${rateLimitCounters.resetAt} <= ${at} then ${resetAt} else ${rateLimitCounters.resetAt} end`,
        },
      }).returning({ count: rateLimitCounters.count, resetAt: rateLimitCounters.resetAt });
    return { count: row!.count, resetAt: row!.resetAt.toISOString() };
  }
  async peekRateLimit(key: string, now: string) {
    const rows = await this.db.select({ count: rateLimitCounters.count, resetAt: rateLimitCounters.resetAt })
      .from(rateLimitCounters).where(eq(rateLimitCounters.key, key)).limit(1);
    const row = rows[0];
    if (!row || row.resetAt.getTime() <= Date.parse(now)) return null;
    return { count: row.count, resetAt: row.resetAt.toISOString() };
  }
  async resetRateLimit(key: string) {
    await this.db.delete(rateLimitCounters).where(eq(rateLimitCounters.key, key));
  }
  async markEmailVerified(userId: string, at: string) {
    await this.db.update(users).set({ emailVerifiedAt: new Date(at) }).where(eq(users.id, userId));
  }
  async getEmailVerifiedAt(userId: string) {
    const r = (await this.db.select({ at: users.emailVerifiedAt }).from(users).where(eq(users.id, userId)))[0];
    return r?.at ? r.at.toISOString() : null;
  }
  async createBusiness(ownerId: string, input: BusinessInput) {
    const [r] = await this.db.insert(businesses).values({
      id: randomUUID(), ownerId, name: input.name, industry: input.industry,
      website: input.website ?? null, country: input.country ?? null, description: input.description ?? null, intake: input.intake ?? null,
    }).returning();
    return toBiz(r!);
  }
  async listBusinesses(ownerId: string) {
    return (await this.db.select().from(businesses).where(eq(businesses.ownerId, ownerId))).map(toBiz);
  }
  async setCountry(id: string, country: string) {
    const [r] = await this.db.update(businesses).set({ country }).where(eq(businesses.id, id)).returning();
    return r ? toBiz(r) : null;
  }
  async setAutoPublish(id: string, enabled: boolean) {
    const [r] = await this.db.update(businesses).set({ autoPublish: enabled }).where(eq(businesses.id, id)).returning();
    return r ? toBiz(r) : null;
  }
  async getBusiness(id: string) {
    const r = (await this.db.select().from(businesses).where(eq(businesses.id, id)))[0];
    return r ? toBiz(r) : null;
  }
  async createSession(businessId: string, transcript: ChatTurn[]) {
    const [r] = await this.db.insert(interviewSessions).values({ id: randomUUID(), businessId, transcript }).returning();
    return toSession(r!);
  }
  async getSession(id: string) {
    const r = (await this.db.select().from(interviewSessions).where(eq(interviewSessions.id, id)))[0];
    return r ? toSession(r) : null;
  }
  async saveSession(id: string, transcript: ChatTurn[], status: "active" | "done") {
    await this.db.update(interviewSessions).set({ transcript, status }).where(eq(interviewSessions.id, id));
  }
  async saveGraph(businessId: string, g: BusinessGraph) {
    await this.db.delete(graphEdges).where(eq(graphEdges.businessId, businessId));
    await this.db.delete(graphNodes).where(eq(graphNodes.businessId, businessId));
    if (g.nodes.length) await this.db.insert(graphNodes).values(g.nodes.map((n) => ({ id: n.id, businessId, type: n.type, label: n.label })));
    if (g.edges.length) await this.db.insert(graphEdges).values(g.edges.map((e) => ({ id: randomUUID(), businessId, fromId: e.from, toId: e.to, relation: e.relation })));
  }
  async getGraph(businessId: string): Promise<BusinessGraph | null> {
    const nodes = await this.db.select().from(graphNodes).where(eq(graphNodes.businessId, businessId));
    if (nodes.length === 0) return null;
    const edges = await this.db.select().from(graphEdges).where(eq(graphEdges.businessId, businessId));
    return {
      nodes: nodes.map((n) => ({ id: n.id, type: n.type as BusinessGraph["nodes"][number]["type"], label: n.label })),
      edges: edges.map((e) => ({ from: e.fromId, to: e.toId, relation: e.relation })),
    };
  }
  async saveProfile(businessId: string, profile: BrandProfile) {
    await this.db.insert(brandProfiles).values({ businessId, profile })
      .onConflictDoUpdate({ target: brandProfiles.businessId, set: { profile, createdAt: sql`now()` } });
  }
  async getProfile(businessId: string) {
    const r = (await this.db.select().from(brandProfiles).where(eq(brandProfiles.businessId, businessId)))[0];
    return r ? (r.profile as BrandProfile) : null;
  }
  async saveStrategy(businessId: string, strategy: Strategy, status: ApprovalStatus) {
    await this.db.insert(strategies).values({ businessId, strategy, status })
      .onConflictDoUpdate({ target: strategies.businessId, set: { strategy, status, updatedAt: sql`now()` } });
  }
  async getStrategy(businessId: string): Promise<StoredStrategy | null> {
    const r = (await this.db.select().from(strategies).where(eq(strategies.businessId, businessId)))[0];
    return r ? { strategy: r.strategy as Strategy, status: r.status === "approved" ? "approved" : "draft" } : null;
  }
  async replaceCalendar(businessId: string, entries: NewCalendarEntry[]) {
    await this.db.delete(calendarEntries).where(eq(calendarEntries.businessId, businessId));
    if (entries.length)
      await this.db.insert(calendarEntries).values(entries.map((e) => ({ ...e, id: randomUUID(), businessId, status: "draft" })));
    return this.listCalendar(businessId);
  }
  async listCalendar(businessId: string) {
    return (await this.db.select().from(calendarEntries).where(eq(calendarEntries.businessId, businessId))
      .orderBy(asc(calendarEntries.date))).map(toEntry);
  }
  async getEntry(id: string) {
    const r = (await this.db.select().from(calendarEntries).where(eq(calendarEntries.id, id)))[0];
    return r ? toEntry(r) : null;
  }
  async updateEntry(id: string, patch: EntryPatch) {
    const set = Object.fromEntries(Object.entries(patch).filter(([, v]) => v !== undefined));
    if (Object.keys(set).length) await this.db.update(calendarEntries).set(set).where(eq(calendarEntries.id, id));
    return this.getEntry(id);
  }
  async createEntry(businessId: string, entry: NewCalendarEntry, status: ApprovalStatus = "draft") {
    const [r] = await this.db.insert(calendarEntries).values({ ...entry, id: randomUUID(), businessId, status }).returning();
    return toEntry(r!);
  }
  async markEntryUsed(id: string, postId: string) {
    const [r] = await this.db.update(calendarEntries).set({ usedByPostId: postId }).where(eq(calendarEntries.id, id)).returning();
    return r ? toEntry(r) : null;
  }
  async deleteEntry(id: string) {
    const rows = await this.db.delete(calendarEntries).where(eq(calendarEntries.id, id)).returning();
    return rows.length > 0;
  }
  async approveCalendar(businessId: string) {
    const rows = await this.db.update(calendarEntries).set({ status: "approved" })
      .where(and(eq(calendarEntries.businessId, businessId), eq(calendarEntries.status, "draft"))).returning();
    return rows.length;
  }
  async createPost(businessId: string, request: string, channel: string | null, publishAt?: string | null) {
    const [r] = await this.db.insert(posts).values({ id: randomUUID(), businessId, request, channel, publishAt: publishAt ? new Date(publishAt) : null }).returning();
    return toPost(r!);
  }
  async getPost(id: string) {
    const r = (await this.db.select().from(posts).where(eq(posts.id, id)))[0];
    return r ? toPost(r) : null;
  }
  async listPosts(businessId: string) {
    return (await this.db.select().from(posts).where(eq(posts.businessId, businessId)).orderBy(asc(posts.createdAt))).map(toPost);
  }
  async updatePost(id: string, patch: PostPatch) {
    const set = postSet(patch);
    if (Object.keys(set).length) await this.db.update(posts).set(set).where(eq(posts.id, id));
  }
  async closeMissedPosts(before: string, businessId: string | null) {
    const rows = await this.db.update(posts)
      .set({ status: "draft_ready", publishAt: null, missedAt: new Date() })
      .where(and(
        isNotNull(posts.publishAt), lte(posts.publishAt, new Date(before)), ne(posts.status, "published"),
        // A post that failed or is still generating is not a missed draft: relabelling it draft_ready hides the
        // failure and removes the retry the studio offers for a failed post.
        inArray(posts.status, MISSED_STATUSES),
        businessId ? eq(posts.businessId, businessId) : undefined,
      )).returning({ id: posts.id });
    return rows.length;
  }
  async claimDuePosts(claim: PublishClaim) {
    const { claimId, now, limit = 20, maxAttempts = 3, claimTtlMs = 5 * 60_000 } = claim;
    const at = new Date(now);
    const staleBefore = new Date(at.getTime() - claimTtlMs);
    const free = or(isNull(posts.publishClaimedAt), lte(posts.publishClaimedAt, staleBefore));
    const candidates = this.db.select({ id: posts.id }).from(posts)
      .where(and(eq(posts.status, "approved"), isNotNull(posts.publishAt), lte(posts.publishAt, at), lt(posts.publishAttempts, maxAttempts), free))
      .orderBy(asc(posts.publishAt)).limit(limit);
    // One UPDATE: Postgres re-checks the claim condition after taking each row's lock, so a
    // row another process just claimed no longer matches and is left to that process.
    const rows = await this.db.update(posts)
      .set({ publishClaimedAt: at, publishClaimedBy: claimId })
      .where(and(inArray(posts.id, candidates), free))
      .returning();
    return rows.map(toPost);
  }
  async releasePostClaim(id: string, claimId: string) {
    await this.db.update(posts).set({ publishClaimedAt: null, publishClaimedBy: null })
      .where(and(eq(posts.id, id), eq(posts.publishClaimedBy, claimId)));
  }
  async bumpPublishAttempts(id: string) {
    const [row] = await this.db.update(posts)
      .set({ publishAttempts: sql`${posts.publishAttempts} + 1`, publishClaimedAt: null, publishClaimedBy: null })
      .where(eq(posts.id, id)).returning({ attempts: posts.publishAttempts });
    return row?.attempts ?? 0;
  }
  async createImage(postId: string, prompt: string, mime: string, data: Buffer) {
    const [r] = await this.db.insert(postImages).values({ id: randomUUID(), postId, prompt, mime, dataBase64: data.toString("base64") }).returning();
    return { id: r!.id, postId, prompt, mime, status: "draft" as const };
  }
  private toImage(r: typeof postImages.$inferSelect): PostImage {
    return { id: r.id, postId: r.postId, prompt: r.prompt, mime: r.mime, status: r.status === "approved" ? "approved" : r.status === "rejected" ? "rejected" : "draft" };
  }
  async getImage(id: string) {
    const r = (await this.db.select().from(postImages).where(eq(postImages.id, id)))[0];
    return r ? { image: this.toImage(r), data: Buffer.from(r.dataBase64, "base64") } : null;
  }
  async listImages(postId: string) {
    return (await this.db.select().from(postImages).where(eq(postImages.postId, postId)).orderBy(asc(postImages.createdAt))).map((r) => this.toImage(r));
  }
  async updateImageData(id: string, data: Buffer) {
    await this.db.update(postImages).set({ dataBase64: data.toString("base64") }).where(eq(postImages.id, id));
  }
  async setImageStatus(id: string, status: PostImage["status"]) {
    await this.db.update(postImages).set({ status }).where(eq(postImages.id, id));
  }
  async logUsage(u: UsageRecord) {
    await this.db.insert(llmUsage).values({
      id: randomUUID(), at: new Date(u.at), model: u.model,
      promptTokens: u.promptTokens, completionTokens: u.completionTokens,
      latencyMs: u.latencyMs, ok: u.ok, error: u.error,
      businessId: u.businessId ?? null,
    });
  }
  async listUsage(ownerId: string, options: { businessId?: string; limit?: number } = {}) {
    // Joined through the owner's businesses: a signed-in user sees their own usage, not the
    // whole database's, which is what the single-tenant shortcut used to do.
    const rows = await this.db.select({ row: llmUsage }).from(llmUsage)
      .innerJoin(businesses, eq(businesses.id, llmUsage.businessId))
      .where(and(eq(businesses.ownerId, ownerId), options.businessId ? eq(llmUsage.businessId, options.businessId) : sql`true`))
      .orderBy(desc(llmUsage.at)).limit(options.limit ?? 1000);
    return rows.map(({ row }) => ({
      at: row.at.toISOString(), model: row.model, promptTokens: row.promptTokens, completionTokens: row.completionTokens,
      latencyMs: row.latencyMs, ok: row.ok, error: row.error, businessId: row.businessId,
    }));
  }
  async saveEmbedding(businessId: string, kind: string, refId: string, vector: number[]) {
    await this.db.insert(contentEmbeddings).values({ id: randomUUID(), businessId, kind, refId, vector });
  }
  async similarEmbeddings(businessId: string, vector: number[], limit = 10): Promise<StoredEmbedding[]> {
    // Cosine in JS over this business's rows: no pgvector dependency, fine at MVP scale (hundreds of rows).
    // Migration 0002 (pgvector + HNSW) is the scale path when a business grows past that.
    const rows = await this.db.select().from(contentEmbeddings).where(eq(contentEmbeddings.businessId, businessId));
    return rows
      .map((r) => ({ id: r.id, businessId, kind: r.kind, refId: r.refId, vector: r.vector, similarity: cosineSimilarity(vector, r.vector) }))
      .sort((a, b) => b.similarity - a.similarity)
      .slice(0, limit);
  }
  private toMetrics(r: typeof postMetrics.$inferSelect): PostMetrics {
    return { postId: r.postId, businessId: r.businessId, reach: r.reach, likes: r.likes, comments: r.comments, shares: r.shares, notes: r.notes ?? undefined, recordedAt: r.recordedAt.toISOString() };
  }
  async saveMetrics(postId: string, businessId: string, m: PostMetricsInput) {
    const values = { postId, businessId, reach: m.reach, likes: m.likes, comments: m.comments, shares: m.shares, notes: m.notes ?? null, recordedAt: new Date() };
    await this.db.insert(postMetrics).values(values)
      .onConflictDoUpdate({ target: postMetrics.postId, set: { reach: values.reach, likes: values.likes, comments: values.comments, shares: values.shares, notes: values.notes, recordedAt: values.recordedAt } });
  }
  async getMetrics(postId: string) {
    const r = (await this.db.select().from(postMetrics).where(eq(postMetrics.postId, postId)))[0];
    return r ? this.toMetrics(r) : null;
  }
  async topPosts(businessId: string, limit = 5) {
    const rows = await this.db.select().from(postMetrics).where(eq(postMetrics.businessId, businessId));
    const score = (m: PostMetrics) => m.likes + 2 * m.comments + 3 * m.shares + m.reach / 100;
    const out: { post: Post; metrics: PostMetrics }[] = [];
    for (const r of rows) {
      const p = await this.getPost(r.postId);
      if (p?.status === "published") out.push({ post: p, metrics: this.toMetrics(r) });
    }
    return out.sort((a, b2) => score(b2.metrics) - score(a.metrics)).slice(0, limit);
  }
}
