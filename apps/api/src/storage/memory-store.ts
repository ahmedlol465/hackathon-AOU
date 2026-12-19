import { randomUUID } from "node:crypto";
import { postAllows } from "@aou/shared";
import type { AudienceEvidence, GenerationRun, ApprovalStatus, BusinessGraph, Business, BusinessInput, BrandProfile, CalendarEntry, ChatTurn, EntryPatch, InterviewSession, NewCalendarEntry, Post, PostImage, PostMetrics, PostMetricsInput, PostStatus, Strategy, StoredStrategy } from "@aou/shared";
import { ATTEMPTS_ERROR, LEASE_MS, STALLED_ERROR, newGeneration, type PostPatch } from "../modules/posts/ai/generation/repository.js";
import { cosineSimilarity } from "../providers/embeddings.js";
import type { UsageRecord } from "../providers/llm.js";
import type { AuthTokenKind, NewAuthToken, NewMetaConnection, PublishClaim, Store, StoredMetaConnection, User } from "./contracts.js";

/** Statuses a missed scheduled post may come from; anything else is not a publishable draft. */
const MISSED_STATUSES: PostStatus[] = ["approved", "draft_ready"];

export class MemoryStore implements Store {
  private generations: { run: GenerationRun; owner: string | null; until: number }[] = [];
  private publishAttempts = new Map<string, number>();
  private generationAttempts = new Map<string, number>();
  private publishClaims = new Map<string, { claimId: string; at: string }>();
  async createPostGeneration(input: { businessId: string; request: string; channel: string | null; publishAt: string | null; evidence: AudienceEvidence[] }) {
    const post = await this.createPost(input.businessId, input.request, input.channel, input.publishAt);
    await this.createGeneration(post.id, "", input.evidence);
    return post;
  }
  async recoverableGenerationPosts() {
    const now = Date.now();
    return this.generations.filter((g) =>
      (g.run.status === "queued" && (!g.run.retryAt || Date.parse(g.run.retryAt) <= now)) ||
      (g.run.status === "running" && g.until <= now),
    ).map((g) => g.run.postId);
  }
  async failStalledGenerations(staleMs: number) {
    const cutoff = Date.now() - staleMs;
    let failed = 0;
    for (const g of this.generations) {
      if (g.run.status !== "running" || g.until > cutoff) continue;
      g.run.status = "failed"; g.run.error = STALLED_ERROR; g.owner = null; g.until = 0;
      const post = this.posts.find((x) => x.id === g.run.postId);
      if (post) Object.assign(post, { status: "failed" as PostStatus, error: STALLED_ERROR });
      failed += 1;
    }
    return failed;
  }
  async failExhaustedGenerations(maxAttempts: number) {
    let failed = 0;
    for (const g of this.generations) {
      if (!["queued", "running"].includes(g.run.status) || (g.run.retryAt && Date.parse(g.run.retryAt) > Date.now()) || (this.generationAttempts.get(g.run.id) ?? 0) < maxAttempts) continue;
      g.run.status = "failed"; g.run.error = ATTEMPTS_ERROR; g.owner = null; g.until = 0;
      const post = this.posts.find((x) => x.id === g.run.postId);
      if (post) Object.assign(post, { status: "failed" as PostStatus, error: ATTEMPTS_ERROR });
      failed += 1;
    }
    return failed;
  }
  async createGeneration(postId: string, feedback: string, evidence: AudienceEvidence[]) {
    const post = this.posts.find((p) => p.id === postId);
    if (!post || !postAllows(post.status, "start_generation")) return null;
    if (this.generations.some((g) => g.run.postId === postId && ["queued", "running", "failed"].includes(g.run.status))) return null;
    const run = newGeneration(postId, feedback, evidence);
    this.generations.push({ run, owner: null, until: 0 });
    for (const entry of this.images.values()) if (entry.image.postId === postId) entry.image.status = "rejected";
    Object.assign(post, { status: "queued", error: null });
    return structuredClone(run);
  }
  async listGenerations(postId: string) { return structuredClone(this.generations.filter((g) => g.run.postId === postId).map((g) => g.run)); }
  async retryGeneration(postId: string) {
    const post = this.posts.find((p) => p.id === postId);
    if (!post || !postAllows(post.status, "retry")) return false;
    const g = this.generations.filter((g) => g.run.postId === postId).at(-1);
    if (!g || g.run.status !== "failed") return false;
    g.run.status = "queued"; g.run.error = null; g.owner = null; g.until = 0;
    // A hand-started retry gets a fresh allowance of automatic attempts.
    this.generationAttempts.delete(g.run.id);
    await this.updatePost(postId, { status: "queued", error: null });
    return true;
  }
  async claimGeneration(postId: string, owner: string) {
    const g = this.generations.filter((g) => g.run.postId === postId).at(-1);
    if (!g || !["queued", "running", "failed"].includes(g.run.status) || g.until > Date.now() || (g.run.retryAt && Date.parse(g.run.retryAt) > Date.now())) return null;
    delete g.run.retryAt;
    g.owner = owner; g.until = Date.now() + LEASE_MS; g.run.status = "running"; g.run.error = null;
    this.generationAttempts.set(g.run.id, (this.generationAttempts.get(g.run.id) ?? 0) + 1);
    return structuredClone(g.run);
  }
  async renewGeneration(id: string, owner: string) {
    const g = this.generations.find((g) => g.run.id === id && g.owner === owner && g.until > Date.now());
    if (!g) return false;
    g.until = Date.now() + LEASE_MS; return true;
  }
  async deferGeneration(run: GenerationRun, owner: string, patch?: PostPatch) {
    const g = this.generations.find((g) => g.run.id === run.id && g.owner === owner && g.until > Date.now());
    if (!g) return false;
    g.run = { ...structuredClone(run), status: "queued" };
    g.owner = null; g.until = 0;
    this.generationAttempts.set(g.run.id, Math.max(0, (this.generationAttempts.get(g.run.id) ?? 1) - 1));
    if (patch) Object.assign(this.posts.find((p) => p.id === run.postId)!, structuredClone(patch));
    return true;
  }
  async saveGeneration(run: GenerationRun, owner: string, patch?: PostPatch) {
    const g = this.generations.find((g) => g.run.id === run.id && g.owner === owner && g.until > Date.now());
    if (!g) return false;
    g.run = structuredClone(run);
    if (patch) Object.assign(this.posts.find((p) => p.id === run.postId)!, structuredClone(patch));
    if (run.status !== "running") { g.owner = null; g.until = 0; }
    return true;
  }
  private users = new Map<string, User>();
  private authTokens = new Map<string, NewAuthToken & { usedAt: string | null }>();
  private emailVerified = new Map<string, string>();
  private rateLimits = new Map<string, { count: number; resetAt: string }>();
  private metaConnections = new Map<string, StoredMetaConnection>();
  private businesses: Business[] = [];
  private sessions = new Map<string, InterviewSession>();
  private profiles = new Map<string, BrandProfile>();
  private strategies = new Map<string, StoredStrategy>();
  private entries: CalendarEntry[] = [];
  private posts: Post[] = [];
  private images = new Map<string, { image: PostImage; data: Buffer }>();
  private usage: UsageRecord[] = [];
  async createUser(u: Omit<User, "id">) {
    const email = u.email.toLowerCase();
    if (this.users.has(email)) return null;
    const user = { ...u, email, id: randomUUID() };
    this.users.set(email, user);
    return user;
  }
  async findUserByEmail(email: string) { return this.users.get(email.toLowerCase()) ?? null; }
  async getUser(id: string) { return [...this.users.values()].find((u) => u.id === id) ?? null; }
  async updatePassword(userId: string, passwordHash: string) {
    const user = await this.getUser(userId);
    if (user) user.passwordHash = passwordHash;
  }
  async createAuthToken(token: NewAuthToken) { this.authTokens.set(token.tokenHash, { ...token, usedAt: null }); }
  async consumeAuthToken(tokenHash: string, kind: AuthTokenKind, now: string) {
    const token = this.authTokens.get(tokenHash);
    if (!token || token.kind !== kind || token.usedAt || Date.parse(token.expiresAt) <= Date.parse(now)) return null;
    token.usedAt = now;
    return token.userId;
  }
  async deleteAuthTokens(userId: string, kind: AuthTokenKind) {
    for (const [hash, token] of this.authTokens) if (token.userId === userId && token.kind === kind) this.authTokens.delete(hash);
  }
  async saveMetaConnection(input: NewMetaConnection) {
    const existing = [...this.metaConnections.values()].find((c) => c.userId === input.userId && c.pageId === input.pageId);
    const saved: StoredMetaConnection = existing
      ? { ...existing, ...input, businessId: existing.businessId }
      : { ...input, id: randomUUID(), businessId: null, createdAt: new Date().toISOString() };
    this.metaConnections.set(saved.id, saved);
    return { ...saved };
  }
  async listMetaConnections(userId: string) {
    return [...this.metaConnections.values()].filter((c) => c.userId === userId).map((c) => ({ ...c }));
  }
  async getMetaConnection(id: string) { const c = this.metaConnections.get(id); return c ? { ...c } : null; }
  async attachMetaConnection(id: string, businessId: string | null) { const c = this.metaConnections.get(id); if (c) c.businessId = businessId; }
  async deleteMetaConnection(id: string) { this.metaConnections.delete(id); }
  async findBusinessConnection(businessId: string, channel: "facebook" | "instagram") {
    const hit = [...this.metaConnections.values()].find((c) => c.businessId === businessId && (channel === "facebook" || c.igUserId !== null));
    return hit ? { ...hit } : null;
  }
  async hitRateLimit(key: string, windowMs: number, now: string) {
    const at = Date.parse(now);
    const current = this.rateLimits.get(key);
    if (!current || Date.parse(current.resetAt) <= at) {
      const fresh = { count: 1, resetAt: new Date(at + windowMs).toISOString() };
      this.rateLimits.set(key, fresh);
      return { ...fresh };
    }
    current.count += 1;
    return { ...current };
  }
  async peekRateLimit(key: string, now: string) {
    const current = this.rateLimits.get(key);
    if (!current || Date.parse(current.resetAt) <= Date.parse(now)) return null;
    return { ...current };
  }
  async resetRateLimit(key: string) { this.rateLimits.delete(key); }
  async markEmailVerified(userId: string, at: string) { this.emailVerified.set(userId, at); }
  async getEmailVerifiedAt(userId: string) { return this.emailVerified.get(userId) ?? null; }
  async createBusiness(ownerId: string, input: BusinessInput) {
    const b: Business = { ...input, id: randomUUID(), ownerId, autoPublish: false, createdAt: new Date().toISOString() };
    this.businesses.push(b);
    return b;
  }
  async listBusinesses(ownerId: string) { return this.businesses.filter((b) => b.ownerId === ownerId); }
  async getBusiness(id: string) { return this.businesses.find((b) => b.id === id) ?? null; }
  async setCountry(id: string, country: string) {
    const b = this.businesses.find((x) => x.id === id);
    if (!b) return null;
    b.country = country;
    return { ...b };
  }
  async setAutoPublish(id: string, enabled: boolean) {
    const b = this.businesses.find((x) => x.id === id);
    if (!b) return null;
    b.autoPublish = enabled;
    return { ...b };
  }
  async createSession(businessId: string, transcript: ChatTurn[]) {
    const s: InterviewSession = { id: randomUUID(), businessId, status: "active", transcript };
    this.sessions.set(s.id, s);
    return structuredClone(s);
  }
  async getSession(id: string) { const s = this.sessions.get(id); return s ? structuredClone(s) : null; }
  async saveSession(id: string, transcript: ChatTurn[], status: "active" | "done") {
    const s = this.sessions.get(id);
    if (s) { s.transcript = structuredClone(transcript); s.status = status; }
  }
  private graphs = new Map<string, BusinessGraph>();
  async saveGraph(businessId: string, g: BusinessGraph) { this.graphs.set(businessId, structuredClone(g)); }
  async getGraph(businessId: string) { const g = this.graphs.get(businessId); return g ? structuredClone(g) : null; }
  async saveProfile(businessId: string, profile: BrandProfile) { this.profiles.set(businessId, structuredClone(profile)); }
  async getProfile(businessId: string) { const p = this.profiles.get(businessId); return p ? structuredClone(p) : null; }
  async saveStrategy(businessId: string, strategy: Strategy, status: ApprovalStatus) {
    this.strategies.set(businessId, structuredClone({ strategy, status }));
  }
  async getStrategy(businessId: string) { const x = this.strategies.get(businessId); return x ? structuredClone(x) : null; }
  async replaceCalendar(businessId: string, entries: NewCalendarEntry[]) {
    this.entries = this.entries.filter((e) => e.businessId !== businessId);
    const made = entries.map((e): CalendarEntry => ({ ...e, id: randomUUID(), businessId, status: "draft" }));
    this.entries.push(...made);
    return this.listCalendar(businessId);
  }
  async listCalendar(businessId: string) {
    return this.entries.filter((e) => e.businessId === businessId).sort((a, b) => a.date.localeCompare(b.date)).map((e) => ({ ...e }));
  }
  async getEntry(id: string) { const e = this.entries.find((x) => x.id === id); return e ? { ...e } : null; }
  async updateEntry(id: string, patch: EntryPatch) {
    const e = this.entries.find((x) => x.id === id);
    if (!e) return null;
    Object.assign(e, Object.fromEntries(Object.entries(patch).filter(([, v]) => v !== undefined)));
    return { ...e };
  }
  async createEntry(businessId: string, entry: NewCalendarEntry, status: ApprovalStatus = "draft") {
    const made: CalendarEntry = { ...entry, id: randomUUID(), businessId, status };
    this.entries.push(made);
    return { ...made };
  }
  async markEntryUsed(id: string, postId: string) {
    const e = this.entries.find((x) => x.id === id);
    if (!e) return null;
    e.usedByPostId = postId;
    return { ...e };
  }
  async deleteEntry(id: string) {
    const before = this.entries.length;
    this.entries = this.entries.filter((e) => e.id !== id);
    return this.entries.length < before;
  }
  async approveCalendar(businessId: string) {
    const mine = this.entries.filter((e) => e.businessId === businessId && e.status === "draft");
    mine.forEach((e) => { e.status = "approved"; });
    return mine.length;
  }
  async createPost(businessId: string, request: string, channel: string | null, publishAt: string | null = null) {
    const p: Post = { id: randomUUID(), businessId, request, channel, status: "queued" as PostStatus, research: null, content: null, firstDraft: null, personaNotes: null, error: null, publishedAt: null, publishAt, externalUrl: null, missedAt: null };
    this.posts.push(p);
    return { ...p };
  }
  async getPost(id: string) { const p = this.posts.find((x) => x.id === id); return p ? structuredClone(p) : null; }
  async listPosts(businessId: string) { return this.posts.filter((p) => p.businessId === businessId).map((p) => structuredClone(p)); }
  async updatePost(id: string, patch: Partial<Pick<Post, "status" | "research" | "content" | "firstDraft" | "personaNotes" | "error" | "publishedAt" | "publishAt" | "externalUrl" | "missedAt">>) {
    const p = this.posts.find((x) => x.id === id);
    if (p) Object.assign(p, structuredClone(patch));
  }
  async closeMissedPosts(before: string, businessId: string | null) {
    const limit = Date.parse(before);
    let closed = 0;
    for (const p of this.posts) {
      if (businessId && p.businessId !== businessId) continue;
      // A failed or still-generating post must keep its own status, or the studio loses both the failure and the
      // retry that goes with it.
      if (!p.publishAt || !MISSED_STATUSES.includes(p.status) || Date.parse(p.publishAt) > limit) continue;
      Object.assign(p, { status: "draft_ready" as PostStatus, publishAt: null, missedAt: new Date().toISOString() });
      closed += 1;
    }
    return closed;
  }
  async claimDuePosts(claim: PublishClaim) {
    const { claimId, now, limit = 20, maxAttempts = 3, claimTtlMs = 5 * 60_000 } = claim;
    const at = Date.parse(now);
    const free = (id: string) => {
      const held = this.publishClaims.get(id);
      return !held || Date.parse(held.at) <= at - claimTtlMs;
    };
    const due = this.posts
      .filter((p) => p.status === "approved" && p.publishAt !== null && Date.parse(p.publishAt) <= at
        && (this.publishAttempts.get(p.id) ?? 0) < maxAttempts && free(p.id))
      .sort((a, b) => Date.parse(a.publishAt!) - Date.parse(b.publishAt!))
      .slice(0, limit);
    for (const post of due) this.publishClaims.set(post.id, { claimId, at: now });
    return due.map((p) => structuredClone(p));
  }
  async releasePostClaim(id: string, claimId: string) {
    if (this.publishClaims.get(id)?.claimId === claimId) this.publishClaims.delete(id);
  }
  async bumpPublishAttempts(id: string) {
    const next = (this.publishAttempts.get(id) ?? 0) + 1;
    this.publishAttempts.set(id, next);
    this.publishClaims.delete(id);
    return next;
  }
  async createImage(postId: string, prompt: string, mime: string, data: Buffer) {
    const image: PostImage = { id: randomUUID(), postId, prompt, mime, status: "draft" };
    this.images.set(image.id, { image, data });
    return { ...image };
  }
  async getImage(id: string) { const x = this.images.get(id); return x ? { image: { ...x.image }, data: x.data } : null; }
  async updateImageData(id: string, data: Buffer) { const x = this.images.get(id); if (x) x.data = data; }
  async listImages(postId: string) { return [...this.images.values()].filter((x) => x.image.postId === postId).map((x) => ({ ...x.image })); }
  async setImageStatus(id: string, status: PostImage["status"]) { const x = this.images.get(id); if (x) x.image.status = status; }
  async logUsage(u: UsageRecord) { this.usage.unshift(u); }
  async listUsage(ownerId: string, options: { businessId?: string; limit?: number } = {}) {
    const mine = new Set(this.businesses.filter((b) => b.ownerId === ownerId).map((b) => b.id));
    return this.usage
      .filter((row) => row.businessId && mine.has(row.businessId) && (!options.businessId || row.businessId === options.businessId))
      .slice(0, options.limit ?? 1000);
  }
  private embeddings: { id: string; businessId: string; kind: string; refId: string; vector: number[] }[] = [];
  private metrics = new Map<string, PostMetrics>();
  async saveMetrics(postId: string, businessId: string, m: PostMetricsInput) {
    this.metrics.set(postId, { postId, businessId, notes: undefined, ...m, recordedAt: new Date().toISOString() });
  }
  async getMetrics(postId: string) { return this.metrics.get(postId) ?? null; }
  async topPosts(businessId: string, limit = 5) {
    const score = (m: PostMetrics) => m.likes + 2 * m.comments + 3 * m.shares + m.reach / 100;
    return this.posts
      .filter((p) => p.businessId === businessId && p.status === "published" && this.metrics.has(p.id))
      .map((p) => ({ post: structuredClone(p), metrics: this.metrics.get(p.id)! }))
      .sort((a, b2) => score(b2.metrics) - score(a.metrics))
      .slice(0, limit);
  }
  async saveEmbedding(businessId: string, kind: string, refId: string, vector: number[]) {
    this.embeddings.push({ id: randomUUID(), businessId, kind, refId, vector });
  }
  async similarEmbeddings(businessId: string, vector: number[], limit = 10) {
    return this.embeddings
      .filter((e) => e.businessId === businessId)
      .map((e) => ({ ...e, similarity: cosineSimilarity(vector, e.vector) }))
      .sort((a, b) => b.similarity - a.similarity)
      .slice(0, limit);
  }
}
