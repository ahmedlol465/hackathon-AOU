import { randomUUID } from "node:crypto";
import type { Business, BusinessInput, BrandProfile, ChatTurn, InterviewSession } from "@aou/shared";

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
  saveProfile(businessId: string, profile: BrandProfile): Promise<void>;
  getProfile(businessId: string): Promise<BrandProfile | null>;
}

export class MemoryStore implements Store {
  private users = new Map<string, User>();
  private businesses: Business[] = [];
  private sessions = new Map<string, InterviewSession>();
  private profiles = new Map<string, BrandProfile>();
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
  async saveProfile(businessId: string, profile: BrandProfile) { this.profiles.set(businessId, structuredClone(profile)); }
  async getProfile(businessId: string) { const p = this.profiles.get(businessId); return p ? structuredClone(p) : null; }
}
