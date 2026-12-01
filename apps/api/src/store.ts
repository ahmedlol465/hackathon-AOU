import { randomUUID } from "node:crypto";
import type { Business, BusinessInput } from "@aou/shared";

export interface User { id: string; email: string; name: string; passwordHash: string }

/** Storage boundary. Phase 2 adds a Postgres implementation of this same interface. */
export interface Store {
  createUser(u: Omit<User, "id">): Promise<User | null>;
  findUserByEmail(email: string): Promise<User | null>;
  createBusiness(ownerId: string, input: BusinessInput): Promise<Business>;
  listBusinesses(ownerId: string): Promise<Business[]>;
}

export class MemoryStore implements Store {
  private users = new Map<string, User>();
  private businesses: Business[] = [];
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
}
