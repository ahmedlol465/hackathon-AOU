import { randomUUID } from "node:crypto";
import { and, asc, desc, eq, sql } from "drizzle-orm";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import type { ApprovalStatus, BusinessGraph, Business, BusinessInput, BrandProfile, CalendarEntry, ChatTurn, EntryPatch, InterviewSession, NewCalendarEntry, Post, PersonaNote, PostContent, PostImage, PostMetrics, PostMetricsInput, Strategy, StoredStrategy } from "@aou/shared";
import type { Store, User } from "../store.js";
import { cosineSimilarity } from "../embeddings.js";
import type { StoredEmbedding } from "../store.js";
import { brandProfiles, businesses, graphEdges, graphNodes, calendarEntries, contentEmbeddings, interviewSessions, llmUsage, postImages, postMetrics, posts, strategies, users } from "./schema.js";
import type { UsageRecord } from "../llm.js";

type DB = PgDatabase<PgQueryResultHKT>;
type BizRow = typeof businesses.$inferSelect;
const toBiz = (r: BizRow): Business => ({
  id: r.id, ownerId: r.ownerId, name: r.name, industry: r.industry,
  ...(r.website ? { website: r.website } : {}),
  ...(r.country ? { country: r.country } : {}),
  ...(r.description ? { description: r.description } : {}),
  ...(r.intake ? { intake: r.intake as Business["intake"] } : {}),
  createdAt: r.createdAt.toISOString(),
});
const toSession = (r: typeof interviewSessions.$inferSelect): InterviewSession => ({
  id: r.id, businessId: r.businessId, status: r.status === "done" ? "done" : "active",
  transcript: r.transcript as ChatTurn[],
});

const toEntry = (r: typeof calendarEntries.$inferSelect): CalendarEntry => ({
  id: r.id, businessId: r.businessId, date: r.date, channel: r.channel, pillar: r.pillar, topic: r.topic,
  status: r.status === "approved" ? "approved" : "draft",
});

const POST_STATUSES = ["queued", "researching", "writing", "reviewing", "draft_ready", "approved", "rejected", "failed", "published"] as const;
const toPost = (r: typeof posts.$inferSelect): Post => ({
  id: r.id, businessId: r.businessId, request: r.request, channel: r.channel,
  status: POST_STATUSES.find((s) => s === r.status) ?? "failed",
  research: r.research, content: (r.content as PostContent | null) ?? null,
  firstDraft: (r.firstDraft as PostContent | null) ?? null,
  personaNotes: (r.personaNotes as PersonaNote[] | null) ?? null, error: r.error,
  publishedAt: r.publishedAt ? r.publishedAt.toISOString() : null,
  publishAt: r.publishAt ? r.publishAt.toISOString() : null, externalUrl: r.externalUrl,
});

export class PgStore implements Store {
  constructor(private db: DB) {}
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
  async updatePost(id: string, patch: Partial<Pick<Post, "status" | "research" | "content" | "firstDraft" | "personaNotes" | "error" | "publishedAt" | "externalUrl">>) {
    const { publishedAt, ...rest } = patch;
    const set = { ...rest, ...(publishedAt !== undefined ? { publishedAt: publishedAt ? new Date(publishedAt) : null } : {}) };
    if (Object.keys(set).length) await this.db.update(posts).set(set).where(eq(posts.id, id));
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
    });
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
  async listUsage(limit = 1000): Promise<UsageRecord[]> {
    const rows = await this.db.select().from(llmUsage).orderBy(desc(llmUsage.at)).limit(limit);
    return rows.map((r) => ({
      at: r.at.toISOString(), model: r.model, promptTokens: r.promptTokens,
      completionTokens: r.completionTokens, latencyMs: r.latencyMs, ok: r.ok, error: r.error,
    }));
  }
}
