import { randomUUID } from "node:crypto";
import { cosineSimilarity } from "./embeddings.js";
import type { UsageRecord } from "./llm.js";
import type { ApprovalStatus, BusinessGraph, Business, BusinessInput, BrandProfile, CalendarEntry, ChatTurn, EntryPatch, InterviewSession, NewCalendarEntry, Post, PostImage, PostMetrics, PostMetricsInput, PostStatus, Strategy, StoredStrategy } from "@aou/shared";

export interface User { id: string; email: string; name: string; passwordHash: string }

/** Storage boundary. MemoryStore and PgStore both pass the same contract tests. */
export interface Store {
  createUser(u: Omit<User, "id">): Promise<User | null>;
  findUserByEmail(email: string): Promise<User | null>;
  createBusiness(ownerId: string, input: BusinessInput): Promise<Business>;
  listBusinesses(ownerId: string): Promise<Business[]>;
  getBusiness(id: string): Promise<Business | null>;
  createSession(businessId: string, transcript: ChatTurn[]): Promise<InterviewSession>;
  getSession(id: string): Promise<InterviewSession | null>;
  saveSession(id: string, transcript: ChatTurn[], status: "active" | "done"): Promise<void>;
  /** Replaces the business knowledge graph. */
  saveGraph(businessId: string, graph: BusinessGraph): Promise<void>;
  getGraph(businessId: string): Promise<BusinessGraph | null>;
  saveProfile(businessId: string, profile: BrandProfile): Promise<void>;
  getProfile(businessId: string): Promise<BrandProfile | null>;
  saveStrategy(businessId: string, strategy: Strategy, status: ApprovalStatus): Promise<void>;
  getStrategy(businessId: string): Promise<StoredStrategy | null>;
  /** Replaces all calendar entries of the business. */
  replaceCalendar(businessId: string, entries: NewCalendarEntry[]): Promise<CalendarEntry[]>;
  listCalendar(businessId: string): Promise<CalendarEntry[]>;
  getEntry(id: string): Promise<CalendarEntry | null>;
  updateEntry(id: string, patch: EntryPatch): Promise<CalendarEntry | null>;
  approveCalendar(businessId: string): Promise<number>;
  createPost(businessId: string, request: string, channel: string | null, publishAt?: string | null): Promise<Post>;
  getPost(id: string): Promise<Post | null>;
  listPosts(businessId: string): Promise<Post[]>;
  updatePost(id: string, patch: Partial<Pick<Post, "status" | "research" | "content" | "firstDraft" | "personaNotes" | "error" | "publishedAt" | "externalUrl">>): Promise<void>;
  createImage(postId: string, prompt: string, mime: string, data: Buffer): Promise<PostImage>;
  /** Replaces the stored bytes of an image (used when the primary blob backend fails). */
  updateImageData(id: string, data: Buffer): Promise<void>;
  getImage(id: string): Promise<{ image: PostImage; data: Buffer } | null>;
  listImages(postId: string): Promise<PostImage[]>;
  setImageStatus(id: string, status: PostImage["status"]): Promise<void>;
  /** Records one LLM call's usage (cost tracking). */
  logUsage(u: UsageRecord): Promise<void>;
  /** Newest first. */
  listUsage(limit?: number): Promise<UsageRecord[]>;
  /** Stores an embedding for a piece of content (post, calendar entry...). */
  saveEmbedding(businessId: string, kind: string, refId: string, vector: number[]): Promise<void>;
  /** The business's embeddings most similar to `vector`, best first, with a cosine similarity score. */
  similarEmbeddings(businessId: string, vector: number[], limit?: number): Promise<StoredEmbedding[]>;
  /** Upserts performance metrics for a post. */
  saveMetrics(postId: string, businessId: string, m: PostMetricsInput): Promise<void>;
  getMetrics(postId: string): Promise<PostMetrics | null>;
  /** Published posts with metrics, best engagement first (likes + 2*comments + 3*shares + reach/100). */
  topPosts(businessId: string, limit?: number): Promise<{ post: Post; metrics: PostMetrics }[]>;
}

export interface StoredEmbedding { id: string; businessId: string; kind: string; refId: string; vector: number[]; similarity: number }

export class MemoryStore implements Store {
  private users = new Map<string, User>();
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
  async createBusiness(ownerId: string, input: BusinessInput) {
    const b: Business = { ...input, id: randomUUID(), ownerId, createdAt: new Date().toISOString() };
    this.businesses.push(b);
    return b;
  }
  async listBusinesses(ownerId: string) { return this.businesses.filter((b) => b.ownerId === ownerId); }
  async getBusiness(id: string) { return this.businesses.find((b) => b.id === id) ?? null; }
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
  async approveCalendar(businessId: string) {
    const mine = this.entries.filter((e) => e.businessId === businessId && e.status === "draft");
    mine.forEach((e) => { e.status = "approved"; });
    return mine.length;
  }
  async createPost(businessId: string, request: string, channel: string | null, publishAt: string | null = null) {
    const p: Post = { id: randomUUID(), businessId, request, channel, status: "queued" as PostStatus, research: null, content: null, firstDraft: null, personaNotes: null, error: null, publishedAt: null, publishAt, externalUrl: null };
    this.posts.push(p);
    return { ...p };
  }
  async getPost(id: string) { const p = this.posts.find((x) => x.id === id); return p ? structuredClone(p) : null; }
  async listPosts(businessId: string) { return this.posts.filter((p) => p.businessId === businessId).map((p) => structuredClone(p)); }
  async updatePost(id: string, patch: Partial<Pick<Post, "status" | "research" | "content" | "firstDraft" | "personaNotes" | "error" | "publishedAt" | "externalUrl">>) {
    const p = this.posts.find((x) => x.id === id);
    if (p) Object.assign(p, structuredClone(patch));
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
  async listUsage(limit = 1000) { return this.usage.slice(0, limit); }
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
