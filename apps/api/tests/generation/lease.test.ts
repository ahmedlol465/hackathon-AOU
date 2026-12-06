import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { afterEach, expect, it, vi } from "vitest";
import { migrate } from "../../src/storage/postgres/migrate.js";
import { PgStore } from "../../src/storage/postgres/pg-store.js";
import { MemoryStore, type Store } from "../../src/storage/index.js";

afterEach(() => vi.useRealTimers());

async function queued(store: Store) {
  const user = (await store.createUser({ email: "lease@example.com", name: "Owner", passwordHash: "h" }))!;
  const b = await store.createBusiness(user.id, { name: "Shop", industry: "retail" });
  const p = await store.createPost(b.id, "new product", null);
  await store.createGeneration(p.id, "", []);
  return p;
}

it("MemoryStore expires abandoned leases and fences a late writer", async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  const store = new MemoryStore(); const p = await queued(store);
  const old = (await store.claimGeneration(p.id, "old"))!;
  await store.saveGeneration({ ...old, next: "culture", market: "checkpoint" }, "old");
  vi.setSystemTime(Date.now() + 61_000);
  expect(await store.renewGeneration(old.id, "old")).toBe(false);
  expect(await store.recoverableGenerationPosts()).toContain(p.id);
  const fresh = (await store.claimGeneration(p.id, "new"))!;
  expect(fresh.market).toBe("checkpoint");
  expect(await store.saveGeneration({ ...old, status: "completed" }, "old", { status: "draft_ready" })).toBe(false);
  expect((await store.getPost(p.id))!.status).toBe("queued");
  expect(await store.saveGeneration({ ...fresh, status: "completed" }, "new", { status: "draft_ready" })).toBe(true);
});

it("Postgres atomically claims, recovers expired work and rejects stale checkpoint writes", async () => {
  const pg = new PGlite();
  try {
    await migrate({ exec: (s) => pg.exec(s), names: async () => (await pg.query<{ name: string }>("SELECT name FROM _migrations")).rows.map((r) => r.name) }, ["0002_vector.sql"]);
    const store = new PgStore(drizzle(pg)); const p = await queued(store);
    const claims = await Promise.all([store.claimGeneration(p.id, "one"), store.claimGeneration(p.id, "two")]);
    expect(claims.filter(Boolean)).toHaveLength(1);
    const old = claims.find(Boolean)!; const owner = claims[0] ? "one" : "two";
    await store.saveGeneration({ ...old, next: "creative", market: "saved" }, owner);
    await pg.query("UPDATE generation_runs SET lease_until = now() - interval '1 second' WHERE id = $1", [old.id]);
    expect(await store.renewGeneration(old.id, owner)).toBe(false);
    expect(await store.recoverableGenerationPosts()).toContain(p.id);
    const fresh = (await store.claimGeneration(p.id, "replacement"))!;
    expect(fresh.market).toBe("saved"); expect(fresh.next).toBe("creative");
    expect(await store.saveGeneration(old, owner, { status: "failed" })).toBe(false);
    expect((await store.getPost(p.id))!.status).toBe("queued");
    expect(await store.saveGeneration({ ...fresh, status: "completed" }, "replacement", { status: "draft_ready" })).toBe(true);
  } finally { await pg.close(); }
}, 30_000);
