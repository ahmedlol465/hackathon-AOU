import pg from "pg";
import { drizzle } from "drizzle-orm/node-postgres";
import { createApp } from "./app.js";
import { migrate } from "./db/migrate.js";
import { PgStore } from "./db/pg-store.js";
import { BullPostQueue, type PostQueue } from "./queue.js";
import { makePostHandler } from "./post-agents.js";
import { CloudflareImageProvider, cloudflareConfigFromEnv } from "./cloudflare-images.js";
import type { ImageProvider } from "./images.js";
import { embeddingConfigFromEnv, OpenAIEmbeddingProvider, type EmbeddingProvider } from "./embeddings.js";
import { loadConfig } from "./lib/config.js";
import { DbBlobs, FsBlobs, type ImageBlobs } from "./media.js";
import { publishersFromEnv } from "./publishers.js";
import { llmConfigFromEnv, OpenAICompatibleProvider, type LLMProvider } from "./llm.js";
import { MemoryStore, type Store } from "./store.js";

const config = loadConfig();

let store: Store = new MemoryStore();
if (process.env.DATABASE_URL) {
  const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
  await migrate({
    exec: (sql) => pool.query(sql),
    names: async () => (await pool.query("SELECT name FROM _migrations")).rows.map((r) => r.name as string),
  }, process.env.SKIP_VECTOR === "1" ? ["0002_vector.sql"] : []);
  store = new PgStore(drizzle(pool));
} else {
  console.warn("DATABASE_URL not set: using in-memory store (data lost on restart)");
}

const llmCfg = llmConfigFromEnv();
if (!llmCfg) console.warn("*** LLM_API_KEY is not set: every AI feature (interview, strategy, calendar, posts) will fail. Add it to .env, load .env, and restart. Or run `npm run demo:api` for a no-key demo. ***");
const llm: LLMProvider = llmCfg
  ? new OpenAICompatibleProvider(llmCfg)
  : { complete: async () => { throw new Error("LLM_API_KEY not set"); } };
if (llm instanceof OpenAICompatibleProvider) {
  llm.onUsage = (r) => { void store.logUsage(r).catch((e) => console.error("usage log failed", (e as Error).message)); };
}
const embCfg = embeddingConfigFromEnv();
const embedder: EmbeddingProvider | undefined = embCfg ? new OpenAIEmbeddingProvider(embCfg) : undefined;
if (!embedder) console.warn("EMBEDDING_MODEL not set: content embeddings disabled");

let queue: PostQueue;
if (process.env.REDIS_URL) {
  const bull = new BullPostQueue(process.env.REDIS_URL);
  bull.startWorker(makePostHandler(store, llm, embedder));
  queue = bull;
} else {
  console.warn("REDIS_URL not set: running post jobs in-process (no retries across restarts)");
  const handle = makePostHandler(store, llm, embedder);
  queue = { enqueue: async (id) => { void handle(id).catch((e) => console.error("post job failed", e.message)); } };
}

const cfCfg = cloudflareConfigFromEnv();
const imageProvider: ImageProvider = cfCfg
  ? new CloudflareImageProvider(cfCfg)
  : { generate: async () => { throw new Error("CLOUDFLARE_ACCOUNT_ID / CLOUDFLARE_API_TOKEN not set"); } };

const blobs: ImageBlobs = config.imageStorageDir
  ? await FsBlobs.open(config.imageStorageDir)
  : (console.warn("IMAGE_STORAGE_DIR not set: image bytes are stored in the database"), new DbBlobs());

const publishers = publishersFromEnv();
if (!publishers.size) console.warn("no platform credentials (META_*): publishing marks posts published manually");

createApp(store, config, llm, queue, imageProvider, blobs, publishers).listen(config.port, () => console.log(`api on :${config.port}`));
