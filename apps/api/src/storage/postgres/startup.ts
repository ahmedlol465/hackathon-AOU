import type pg from "pg";
import { migrate } from "./migrate.js";

/** API and worker may boot together. A session-scoped lock on one dedicated client
 * serializes migration discovery/application across processes. */
export async function migratePostgres(pool: Pick<pg.Pool, "connect">, skip: string[] = []) {
  const client = await pool.connect();
  let unlocked = false;
  try {
    await client.query("SELECT pg_advisory_lock(89231, 1)");
    try {
      await migrate({ exec: (sql) => client.query(sql), names: async () => (await client.query("SELECT name FROM _migrations")).rows.map((r) => r.name as string) }, skip);
    } finally {
      await client.query("SELECT pg_advisory_unlock(89231, 1)");
      unlocked = true;
    }
  } finally { client.release(!unlocked); }
}
