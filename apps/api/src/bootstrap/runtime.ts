import pg from "pg";
import { drizzle } from "drizzle-orm/node-postgres";
import type { AppContext } from "../http/context.js";
import { loadConfig } from "../lib/config.js";
import { MemoryStore, type Store } from "../storage/index.js";
import { PgStore } from "../storage/postgres/pg-store.js";
import { migratePostgres } from "../storage/postgres/startup.js";
import { llmProviderFromEnv, type LLMProvider } from "../providers/llm.js";
import { embeddingConfigFromEnv, OpenAIEmbeddingProvider } from "../providers/embeddings.js";
import { CloudflareImageProvider, cloudflareConfigFromEnv } from "../providers/cloudflare-images.js";
import { ImageProviderError } from "../providers/images.js";
import { DbBlobs, FsBlobs } from "../providers/blobs.js";
import { publishersFromEnv } from "../providers/publishers.js";
import { BullPostQueue, type PostQueue } from "../jobs/post-queue.js";
import { makePostHandler } from "../modules/posts/ai/handler.js";
import { evidenceCollectorFromEnv } from "../modules/posts/ai/generation/evidence.js";
import { recoverGenerations } from "../modules/posts/ai/generation/recovery.js";
import { publishingServiceFor } from "../modules/publishing/publishing.module.js";
import { MAX_PUBLISH_ATTEMPTS, PUBLISH_SWEEP_MS, publishDuePosts } from "../jobs/publish-scheduler.js";
import { mediaSecret, publicImageUrl } from "../lib/media-signature.js";
import { createMailer } from "../lib/mailer.js";
import { currentBusinessId } from "../lib/usage-context.js";
import { metaClientFromEnv } from "../providers/meta-graph.js";

export type RuntimeRole = "embedded" | "api" | "worker";
export function validateRuntimeRole(role: RuntimeRole, env: NodeJS.ProcessEnv = process.env) {
  if (role !== "embedded" && (!env.DATABASE_URL || !env.REDIS_URL)) throw new Error("Separate API/worker processes require both DATABASE_URL and REDIS_URL so they share state and jobs");
}

/** One composition root for both processes. No provider selection lives in routers or services. */
export async function createRuntime(role: RuntimeRole = "embedded") {
  validateRuntimeRole(role);
  const config = loadConfig();
  const cleanup: (() => Promise<unknown>)[] = [];
  let closing: Promise<void> | undefined;
  const close = () => closing ??= (async () => {
    for (const dispose of [...cleanup].reverse()) {
      try { await dispose(); } catch (e) { console.error("Runtime cleanup failed", (e as Error).message); }
    }
  })();
  try {
    let store: Store = new MemoryStore();
    if (process.env.DATABASE_URL) {
      const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
      cleanup.push(() => pool.end());
      await migratePostgres(pool, process.env.SKIP_VECTOR === "1" ? ["0002_vector.sql"] : []);
      store = new PgStore(drizzle(pool));
    } else console.warn("DATABASE_URL not set: memory storage is lost on restart");

    const configuredLlm = llmProviderFromEnv();
    const llm: LLMProvider = configuredLlm ?? { complete: async () => { throw new Error("LLM_API_KEY not set"); } };
    if (!configuredLlm) console.warn("LLM provider not configured: set LLM_PROVIDERS_JSON or the legacy LLM_API_KEY variables");
    else if (configuredLlm.routeStatus) console.info(`LLM routes at startup: ${configuredLlm.routeStatus().map((route) => `${route.id}=${route.status}`).join(", ")}`);
    llm.onUsage = (record) => { void store.logUsage({ ...record, businessId: currentBusinessId() }).catch((e) => console.error("Usage logging failed", (e as Error).message)); };
    const embeddingConfig = embeddingConfigFromEnv();
    const embedder = embeddingConfig ? new OpenAIEmbeddingProvider(embeddingConfig) : undefined;
    const handler = makePostHandler(store, llm, embedder, evidenceCollectorFromEnv());
    let queue: PostQueue;
    if (process.env.REDIS_URL) {
      const bull = new BullPostQueue(process.env.REDIS_URL);
      cleanup.push(() => bull.close());
      if (role !== "api") bull.startWorker(handler);
      queue = bull;
    } else {
      const active = new Set<Promise<void>>();
      queue = { enqueue: async (id) => {
        const job = handler(id).catch((e) => console.error("Post job failed", (e as Error).message));
        active.add(job);
        void job.finally(() => active.delete(job));
      } };
      cleanup.push(() => Promise.allSettled([...active]));
    }

    let stopped = false, recovering = false;
    const recover = async () => {
      if (stopped || recovering) return;
      recovering = true;
      try { await recoverGenerations(store, queue); }
      catch (e) { if (!stopped) console.error("Generation recovery failed", (e as Error).message); }
      finally { recovering = false; }
    };
    const timer = setInterval(() => void recover(), 30_000);
    timer.unref();
    cleanup.push(async () => { stopped = true; clearInterval(timer); });
    void recover();

    const imageConfig = cloudflareConfigFromEnv();
    const images = imageConfig ? new CloudflareImageProvider(imageConfig) : { generate: async () => { throw new ImageProviderError("not_configured", "Image provider not configured: set CLOUDFLARE_ACCOUNT_ID and CLOUDFLARE_API_TOKEN"); } };
    const blobs = config.imageStorageDir ? await FsBlobs.open(config.imageStorageDir) : new DbBlobs();
    const mediaUrl = (id: string) => publicImageUrl(config.publicMediaBaseUrl, id, mediaSecret(config.jwtSecret));
    const publishers = publishersFromEnv(process.env, mediaUrl);
    const publishing = publishingServiceFor({ store, blobs, publishers, config });

    // Scheduled publishing belongs to the HTTP role: the worker stays focused on generation.
    let sweep = async () => {};
    if (role !== "worker") {
      let sweeping = false;
      sweep = async () => {
        if (stopped || sweeping) return;
        sweeping = true;
        try {
          const result = await publishDuePosts({ store, publishing });
          if (result.published.length) console.log(`Scheduled publishing: ${result.published.length} post(s) published`);
          for (const failure of result.failed) console.warn(`Scheduled publishing failed for ${failure.postId} (attempt ${failure.attempts}/${MAX_PUBLISH_ATTEMPTS})${failure.gaveUp ? ", giving up" : ""}: ${failure.error}`);
        } catch (e) { if (!stopped) console.error("Scheduled publishing sweep failed", (e as Error).message); }
        finally { sweeping = false; }
      };
      const publishTimer = setInterval(() => void sweep(), PUBLISH_SWEEP_MS);
      publishTimer.unref();
      cleanup.push(async () => clearInterval(publishTimer));
      void sweep();
    }

    const context: AppContext = {
      store, config, llm, queue, images, blobs, publishers,
      mailer: createMailer(config.smtp),
      meta: metaClientFromEnv(process.env, config.oauthBaseUrl ? `${config.oauthBaseUrl}/api/integrations/meta/callback` : undefined),
      // Hosts that run no worker and sleep between requests call this from a cron job.
      maintenance: async () => { await recover(); await sweep(); },
    };
    return { context, close };
  } catch (e) { await close(); throw e; }
}
