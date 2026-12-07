import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

export interface SqlExec {
  exec(sql: string): Promise<unknown>;
  names(): Promise<string[]>;
}
export const migrationsDir = fileURLToPath(new URL("../../../migrations", import.meta.url));

/** Applies *.sql files in name order, once each. `skip` leaves files out (e.g. vector in PGlite). */
export async function migrate(db: SqlExec, skip: string[] = []) {
  await db.exec("CREATE TABLE IF NOT EXISTS _migrations (name text PRIMARY KEY)");
  const done = new Set(await db.names());
  for (const f of readdirSync(migrationsDir).filter((x) => x.endsWith(".sql")).sort()) {
    if (skip.includes(f) || done.has(f)) continue;
    await db.exec(`BEGIN; ${readFileSync(join(migrationsDir, f), "utf8")}; INSERT INTO _migrations VALUES ('${f}'); COMMIT;`);
  }
}
