import { randomUUID } from "node:crypto";
import { eq, sql } from "drizzle-orm";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import type { Business, BusinessInput, BrandProfile, ChatTurn, InterviewSession } from "@aou/shared";
import type { Store, User } from "../store.js";
import { brandProfiles, businesses, interviewSessions, users } from "./schema.js";

type DB = PgDatabase<PgQueryResultHKT>;
type BizRow = typeof businesses.$inferSelect;
const toBiz = (r: BizRow): Business => ({
  id: r.id, ownerId: r.ownerId, name: r.name, industry: r.industry,
  ...(r.website ? { website: r.website } : {}),
  ...(r.country ? { country: r.country } : {}),
  ...(r.description ? { description: r.description } : {}),
  createdAt: r.createdAt.toISOString(),
});
const toSession = (r: typeof interviewSessions.$inferSelect): InterviewSession => ({
  id: r.id, businessId: r.businessId, status: r.status === "done" ? "done" : "active",
  transcript: r.transcript as ChatTurn[],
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
      website: input.website ?? null, country: input.country ?? null, description: input.description ?? null,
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
  async saveProfile(businessId: string, profile: BrandProfile) {
    await this.db.insert(brandProfiles).values({ businessId, profile })
      .onConflictDoUpdate({ target: brandProfiles.businessId, set: { profile, createdAt: sql`now()` } });
  }
  async getProfile(businessId: string) {
    const r = (await this.db.select().from(brandProfiles).where(eq(brandProfiles.businessId, businessId)))[0];
    return r ? (r.profile as BrandProfile) : null;
  }
}
