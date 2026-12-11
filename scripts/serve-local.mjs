#!/usr/bin/env node
/**
 * A throwaway copy of the API for measuring and poking at: no Postgres server, no real model.
 *
 * It runs the real app over an in-process Postgres (PGlite) or the memory store, with a mock
 * model and a mock image provider, so a load test or a manual check never touches the live site
 * and needs nothing beyond the repo's own dependencies.
 *
 *   npx tsx scripts/serve-local.mjs                        # PGlite, port 3100
 *   STORE=memory PORT=3101 npx tsx scripts/serve-local.mjs
 *   WIDE_LIMITS=1 npx tsx scripts/serve-local.mjs          # no rate limits, to measure sign-in cost
 *
 * Then point the load script at it:
 *   node scripts/loadtest.mjs --url http://127.0.0.1:3100 --concurrency 50 --scenario read
 */
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import express from "express";
import { createApp } from "../apps/api/src/app.ts";
import { PgStore } from "../apps/api/src/storage/postgres/pg-store.ts";
import { migrate } from "../apps/api/src/storage/postgres/migrate.ts";
import { MemoryStore } from "../apps/api/src/storage/index.ts";
import { MockProvider } from "../apps/api/src/providers/llm.ts";
import { MockImageProvider } from "../apps/api/src/providers/images.ts";
import { InlineQueue } from "../apps/api/src/jobs/post-queue.ts";

const port = Number(process.env.PORT ?? 3100);
const mode = process.env.STORE ?? "pglite";

let store;
if (mode === "memory") store = new MemoryStore();
else {
  const pg = new PGlite();
  await migrate(
    { exec: (sql) => pg.exec(sql), names: async () => (await pg.query("SELECT name FROM _migrations")).rows.map((r) => r.name) },
    ["0002_vector.sql"],
  );
  store = new PgStore(drizzle(pg));
}

const app = createApp({
  store,
  config: {
    port,
    jwtSecret: "local-loadtest-secret-123456",
    webBaseUrl: "http://localhost:5173",
    // A load test would otherwise measure the limiter: every attempt comes from one address.
    ...(process.env.WIDE_LIMITS === "1"
      ? {
          rateLimits: {
            login: { limit: 10_000_000, windowMs: 60_000 },
            pair: { limit: 10_000_000, windowMs: 60_000 },
            account: { limit: 10_000_000, windowMs: 60_000, firstLockMs: 1_000, maxLockMs: 1_000 },
          },
        }
      : {}),
  },
  llm: new MockProvider(["ok"]),
  queue: new InlineQueue(),
  images: new MockImageProvider(),
});

// The production entry mounts the API under /api, so the load script can use one URL shape.
const root = express();
root.use("/api", app);
root.listen(port, () => console.log(`listening ${port}, store=${mode}${process.env.WIDE_LIMITS === "1" ? ", limits off" : ""}`));
