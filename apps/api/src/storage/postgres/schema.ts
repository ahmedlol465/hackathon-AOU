import { boolean, integer, jsonb, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";
import type { GenerationRun } from "@aou/shared";

export const generationRuns = pgTable("generation_runs", {
  id: uuid("id").primaryKey(),
  postId: uuid("post_id").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  status: text("status").notNull(),
  leaseOwner: text("lease_owner"),
  leaseUntil: timestamp("lease_until", { withTimezone: true }),
  data: jsonb("data").$type<GenerationRun>().notNull(),
});

export const users = pgTable("users", {
  id: uuid("id").primaryKey(),
  email: text("email").notNull().unique(),
  name: text("name").notNull(),
  passwordHash: text("password_hash").notNull(),
  emailVerifiedAt: timestamp("email_verified_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});
export const metaConnections = pgTable("meta_connections", {
  id: uuid("id").primaryKey(),
  userId: uuid("user_id").notNull(),
  pageId: text("page_id").notNull(),
  pageName: text("page_name").notNull(),
  igUserId: text("ig_user_id"),
  igUsername: text("ig_username"),
  sealedToken: text("sealed_token").notNull(),
  businessId: uuid("business_id"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});
export const rateLimitCounters = pgTable("rate_limit_counters", {
  key: text("key").primaryKey(),
  count: integer("count").notNull(),
  resetAt: timestamp("reset_at", { withTimezone: true }).notNull(),
});
export const authTokens = pgTable("auth_tokens", {
  id: uuid("id").primaryKey(),
  userId: uuid("user_id").notNull(),
  kind: text("kind").notNull(),
  tokenHash: text("token_hash").notNull(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  usedAt: timestamp("used_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});
export const businesses = pgTable("businesses", {
  id: uuid("id").primaryKey(),
  ownerId: uuid("owner_id").notNull(),
  name: text("name").notNull(),
  industry: text("industry").notNull(),
  website: text("website"),
  country: text("country"),
  description: text("description"),
  intake: jsonb("intake"),
  autoPublish: boolean("auto_publish").notNull().default(false),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});
export const interviewSessions = pgTable("interview_sessions", {
  id: uuid("id").primaryKey(),
  businessId: uuid("business_id").notNull(),
  status: text("status").notNull().default("active"),
  transcript: jsonb("transcript").$type<unknown[]>().notNull().default([]),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});
export const brandProfiles = pgTable("brand_profiles", {
  businessId: uuid("business_id").primaryKey(),
  profile: jsonb("profile").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const strategies = pgTable("strategies", {
  businessId: uuid("business_id").primaryKey(),
  strategy: jsonb("strategy").notNull(),
  status: text("status").notNull().default("draft"),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});
export const calendarEntries = pgTable("calendar_entries", {
  id: uuid("id").primaryKey(),
  businessId: uuid("business_id").notNull(),
  date: text("date").notNull(),
  channel: text("channel").notNull(),
  pillar: text("pillar").notNull(),
  topic: text("topic").notNull(),
  status: text("status").notNull().default("draft"),
  usedByPostId: uuid("used_by_post_id"),
});

export const posts = pgTable("posts", {
  id: uuid("id").primaryKey(),
  businessId: uuid("business_id").notNull(),
  request: text("request").notNull(),
  channel: text("channel"),
  status: text("status").notNull().default("queued"),
  research: text("research"),
  content: jsonb("content"),
  firstDraft: jsonb("first_draft"),
  personaNotes: jsonb("persona_notes"),
  error: text("error"),
  publishedAt: timestamp("published_at", { withTimezone: true }),
  publishAt: timestamp("publish_at", { withTimezone: true }),
  missedAt: timestamp("missed_at", { withTimezone: true }),
  publishAttempts: integer("publish_attempts").notNull().default(0),
  publishClaimedAt: timestamp("publish_claimed_at", { withTimezone: true }),
  publishClaimedBy: text("publish_claimed_by"),
  externalUrl: text("external_url"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const postImages = pgTable("post_images", {
  id: uuid("id").primaryKey(),
  postId: uuid("post_id").notNull(),
  prompt: text("prompt").notNull(),
  mime: text("mime").notNull(),
  dataBase64: text("data_base64").notNull(),
  status: text("status").notNull().default("draft"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const llmUsage = pgTable("llm_usage", {
  id: uuid("id").primaryKey(),
  at: timestamp("at", { withTimezone: true }).notNull().defaultNow(),
  model: text("model").notNull(),
  promptTokens: integer("prompt_tokens"),
  completionTokens: integer("completion_tokens"),
  latencyMs: integer("latency_ms").notNull(),
  ok: boolean("ok").notNull(),
  error: text("error"),
  businessId: uuid("business_id"),
});

export const contentEmbeddings = pgTable("content_embeddings", {
  id: uuid("id").primaryKey(),
  businessId: uuid("business_id").notNull(),
  kind: text("kind").notNull(),
  refId: text("ref_id").notNull(),
  vector: jsonb("vector").notNull().$type<number[]>(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const postMetrics = pgTable("post_metrics", {
  postId: uuid("post_id").primaryKey(),
  businessId: uuid("business_id").notNull(),
  reach: integer("reach").notNull().default(0),
  likes: integer("likes").notNull().default(0),
  comments: integer("comments").notNull().default(0),
  shares: integer("shares").notNull().default(0),
  notes: text("notes"),
  recordedAt: timestamp("recorded_at", { withTimezone: true }).notNull().defaultNow(),
});

export const graphNodes = pgTable("graph_nodes", {
  id: uuid("id").primaryKey(),
  businessId: uuid("business_id").notNull(),
  type: text("type").notNull(),
  label: text("label").notNull(),
});
export const graphEdges = pgTable("graph_edges", {
  id: uuid("id").primaryKey(),
  businessId: uuid("business_id").notNull(),
  fromId: uuid("from_id").notNull(),
  toId: uuid("to_id").notNull(),
  relation: text("relation").notNull(),
});
