import pg from "pg";
import { drizzle } from "drizzle-orm/node-postgres";
import { createApp } from "./app.js";
import { migrate } from "./db/migrate.js";
import { PgStore } from "./db/pg-store.js";
import { loadConfig } from "./lib/config.js";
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
const llm: LLMProvider = llmCfg
  ? new OpenAICompatibleProvider(llmCfg)
  : { complete: async () => { throw new Error("LLM_API_KEY not set"); } };

createApp(store, config, llm).listen(config.port, () => console.log(`api on :${config.port}`));
