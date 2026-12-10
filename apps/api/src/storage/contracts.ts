import type { ApprovalStatus, BusinessGraph, Business, BusinessInput, BrandProfile, CalendarEntry, ChatTurn, EntryPatch, InterviewSession, NewCalendarEntry, Post, PostImage, PostMetrics, PostMetricsInput, Strategy, StoredStrategy } from "@aou/shared";
import type { UsageRecord } from "../providers/llm.js";
import type { GenerationRepository } from "../modules/posts/ai/generation/repository.js";

export interface User { id: string; email: string; name: string; passwordHash: string }
/** One-time links: a password reset, or proving the address belongs to the person who registered. */
export type AuthTokenKind = "reset" | "verify";
export interface NewAuthToken { id: string; userId: string; kind: AuthTokenKind; tokenHash: string; expiresAt: string }

interface StorageMethods {
  createUser(u: Omit<User, "id">): Promise<User | null>;
  findUserByEmail(email: string): Promise<User | null>;
  getUser(id: string): Promise<User | null>;
  updatePassword(userId: string, passwordHash: string): Promise<void>;
  /** Stores a one-time token. Only its hash is kept, never the link itself. */
  createAuthToken(token: NewAuthToken): Promise<void>;
  /** Marks a token used and returns its user id, or null when unknown, used or expired. */
  consumeAuthToken(tokenHash: string, kind: AuthTokenKind, now: string): Promise<string | null>;
  /** Drops every outstanding token of one kind for a user (issuing a new one invalidates the old). */
  deleteAuthTokens(userId: string, kind: AuthTokenKind): Promise<void>;
  markEmailVerified(userId: string, at: string): Promise<void>;
  getEmailVerifiedAt(userId: string): Promise<string | null>;
  /**
   * Counts one hit against a fixed window in shared storage, so a restart or a second
   * instance does not forget how many attempts a client has already used.
   */
  hitRateLimit(key: string, windowMs: number, now: string): Promise<RateLimitHit>;
  /** Reads a counter without counting a hit. Null when it is unknown or its window has passed. */
  peekRateLimit(key: string, now: string): Promise<RateLimitHit | null>;
  /** Drops a counter, so the next attempt starts from zero. */
  resetRateLimit(key: string): Promise<void>;
  /** Saves (or refreshes) one Facebook page the user connected, keeping any business link it had. */
  saveMetaConnection(input: NewMetaConnection): Promise<StoredMetaConnection>;
  listMetaConnections(userId: string): Promise<StoredMetaConnection[]>;
  getMetaConnection(id: string): Promise<StoredMetaConnection | null>;
  /** Links a page to a business, or unlinks it when `businessId` is null. */
  attachMetaConnection(id: string, businessId: string | null): Promise<void>;
  deleteMetaConnection(id: string): Promise<void>;
  /** The page a business publishes through for a channel, if it has connected one. */
  findBusinessConnection(businessId: string, channel: "facebook" | "instagram"): Promise<StoredMetaConnection | null>;
  createBusiness(ownerId: string, input: BusinessInput): Promise<Business>;
  listBusinesses(ownerId: string): Promise<Business[]>;
  getBusiness(id: string): Promise<Business | null>;
  /** Turns the workspace's automatic publishing on or off. */
  setAutoPublish(id: string, enabled: boolean): Promise<Business | null>;
  /** Sets the workspace's country, which the plan and its language follow. */
  setCountry(id: string, country: string): Promise<Business | null>;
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
  /** Adds one entry the owner wrote by hand; `status` decides whether it joins an approved calendar. */
  createEntry(businessId: string, entry: NewCalendarEntry, status: ApprovalStatus): Promise<CalendarEntry>;
  deleteEntry(id: string): Promise<boolean>;
  /** Records the post an entry became, so a used idea is not offered again. */
  markEntryUsed(id: string, postId: string): Promise<CalendarEntry | null>;
  approveCalendar(businessId: string): Promise<number>;
  createPost(businessId: string, request: string, channel: string | null, publishAt?: string | null): Promise<Post>;
  getPost(id: string): Promise<Post | null>;
  listPosts(businessId: string): Promise<Post[]>;
  updatePost(id: string, patch: Partial<Pick<Post, "status" | "research" | "content" | "firstDraft" | "personaNotes" | "error" | "publishedAt" | "externalUrl">>): Promise<void>;
  /**
   * Takes the approved posts whose scheduled time has arrived, oldest first, and marks them
   * claimed by `claimId` in the same statement. Two API processes therefore never take the
   * same post; a claim older than `claimTtlMs` is treated as abandoned and can be taken again.
   */
  claimDuePosts(claim: PublishClaim): Promise<Post[]>;
  /** Returns posts whose scheduled time passed long ago to drafts, and says how many. */
  closeMissedPosts(before: string, businessId: string | null): Promise<number>;
  /** Drops a claim this caller still holds, after the post was published. */
  releasePostClaim(id: string, claimId: string): Promise<void>;
  /** Counts one failed scheduled publish, drops the claim, and returns the new attempt count. */
  bumpPublishAttempts(id: string): Promise<number>;
  createImage(postId: string, prompt: string, mime: string, data: Buffer): Promise<PostImage>;
  /** Replaces the stored bytes of an image (used when the primary blob backend fails). */
  updateImageData(id: string, data: Buffer): Promise<void>;
  getImage(id: string): Promise<{ image: PostImage; data: Buffer } | null>;
  listImages(postId: string): Promise<PostImage[]>;
  setImageStatus(id: string, status: PostImage["status"]): Promise<void>;
  /** Records one LLM call's usage (cost tracking), attributed to its business when known. */
  logUsage(u: UsageRecord): Promise<void>;
  /** Newest first, limited to businesses this owner has: usage is never another tenant's numbers. */
  listUsage(ownerId: string, options?: { businessId?: string; limit?: number }): Promise<UsageRecord[]>;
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

/** One sweep's claim on the scheduled queue. */
export interface PublishClaim { claimId: string; now: string; limit?: number; maxAttempts?: number; claimTtlMs?: number }

/** Result of counting one hit: how many this window now holds, and when the window ends. */
export interface RateLimitHit { count: number; resetAt: string }

/** A Facebook page the user connected, plus the Instagram account attached to it. */
export interface MetaConnection {
  id: string; userId: string; pageId: string; pageName: string;
  igUserId: string | null; igUsername: string | null; businessId: string | null; createdAt: string;
}
/** Stored form: the page token stays encrypted until the publishing path needs it. */
export interface StoredMetaConnection extends MetaConnection { sealedToken: string }
export interface NewMetaConnection {
  userId: string; pageId: string; pageName: string;
  igUserId: string | null; igUsername: string | null; sealedToken: string;
}

export interface StoredEmbedding { id: string; businessId: string; kind: string; refId: string; vector: number[]; similarity: number }

export type IdentityStore = Pick<StorageMethods, "createUser" | "findUserByEmail">;
export type AccountStore = Pick<StorageMethods, "findUserByEmail" | "getUser" | "updatePassword" | "createAuthToken" | "consumeAuthToken" | "deleteAuthTokens" | "markEmailVerified" | "getEmailVerifiedAt">;
export type BusinessStore = Pick<StorageMethods, "createBusiness" | "listBusinesses" | "getBusiness" | "setAutoPublish" | "setCountry" | "createSession" | "getSession" | "saveSession" | "saveGraph" | "getGraph" | "saveProfile" | "getProfile" | "getStrategy">;
export type PlanningStore = Pick<StorageMethods, "saveStrategy" | "getStrategy" | "replaceCalendar" | "listCalendar" | "getEntry" | "updateEntry" | "createEntry" | "deleteEntry" | "markEntryUsed" | "approveCalendar">;
export type PostStore = Pick<StorageMethods, "createPost" | "getPost" | "listPosts" | "updatePost" | "closeMissedPosts">;
/** What scheduled publishing needs: the due queue and the failure counter. */
export type PublishStore = Pick<StorageMethods, "claimDuePosts" | "releasePostClaim" | "bumpPublishAttempts" | "updatePost" | "closeMissedPosts">;
export type MediaStore = Pick<StorageMethods, "createImage" | "updateImageData" | "getImage" | "listImages" | "setImageStatus">;
export type RateLimitStore = Pick<StorageMethods, "hitRateLimit" | "peekRateLimit" | "resetRateLimit">;
export type IntegrationsStore = Pick<StorageMethods,
  "saveMetaConnection" | "listMetaConnections" | "getMetaConnection" | "attachMetaConnection" | "deleteMetaConnection" | "findBusinessConnection">;
export type UsageStore = Pick<StorageMethods, "logUsage" | "listUsage">;
export type LearningStore = Pick<StorageMethods, "saveEmbedding" | "similarEmbeddings" | "saveMetrics" | "getMetrics" | "topPosts">;
/** Composite only at the application boundary; features can depend on narrow contracts. */
export interface Store extends IdentityStore, AccountStore, BusinessStore, PlanningStore, PostStore, PublishStore, MediaStore, UsageStore, LearningStore, RateLimitStore, IntegrationsStore, GenerationRepository {}
