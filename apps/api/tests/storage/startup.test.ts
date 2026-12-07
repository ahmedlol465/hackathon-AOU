import type pg from "pg";
import { expect, it, vi } from "vitest";
import { migratePostgres } from "../../src/storage/postgres/startup.js";

function setup(failOn?: string) {
  const queries: string[] = [];
  const release = vi.fn();
  const client = { query: async (sql: string) => {
    queries.push(sql);
    if (failOn && sql.includes(failOn)) throw new Error("simulated database failure");
    return { rows: [] };
  }, release };
  const connect = vi.fn(async () => client);
  return { queries, release, connect, pool: { connect } as unknown as Pick<pg.Pool, "connect"> };
}

it("serializes migration discovery/application on one dedicated Postgres session", async () => {
  const state = setup();
  await migratePostgres(state.pool, ["0002_vector.sql"]);
  expect(state.connect).toHaveBeenCalledTimes(1);
  expect(state.queries[0]).toContain("pg_advisory_lock");
  expect(state.queries.some((q) => q.includes("0014_generation_runs.sql"))).toBe(true);
  expect(state.queries.at(-1)).toContain("pg_advisory_unlock");
  expect(state.release).toHaveBeenCalledWith(false);
});

it("releases the migration lock when a migration fails", async () => {
  const state = setup("CREATE TABLE IF NOT EXISTS _migrations");
  await expect(migratePostgres(state.pool)).rejects.toThrow("simulated");
  expect(state.queries.at(-1)).toContain("pg_advisory_unlock");
  expect(state.release).toHaveBeenCalledWith(false);
});

it("destroys a session if its advisory lock could not be released", async () => {
  const state = setup("pg_advisory_unlock");
  await expect(migratePostgres(state.pool, ["0002_vector.sql"])).rejects.toThrow("simulated");
  expect(state.release).toHaveBeenCalledWith(true);
});
