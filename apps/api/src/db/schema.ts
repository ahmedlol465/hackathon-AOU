import { jsonb, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";

export const users = pgTable("users", {
  id: uuid("id").primaryKey(),
  email: text("email").notNull().unique(),
  name: text("name").notNull(),
  passwordHash: text("password_hash").notNull(),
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
