import type { Config } from "../lib/config.js";
import type { ImageProvider } from "../providers/images.js";
import type { LLMProvider } from "../providers/llm.js";
import type { ImageBlobs } from "../providers/blobs.js";
import type { Publisher } from "../providers/publishers.js";
import type { Mailer } from "../lib/mailer.js";
import type { MetaClient } from "../providers/meta-graph.js";
import type { PostQueue } from "../jobs/post-queue.js";
import type { Store } from "../storage/index.js";
import type { SourceExtractor } from "../modules/posts/ai/generation/source-extractor.js";

/** Everything the HTTP layer depends on. Each field is an interface, so tests and main.ts inject their own. */
export interface AppContext {
  store: Store;
  config: Config;
  llm: LLMProvider;
  queue: PostQueue;
  images: ImageProvider;
  blobs: ImageBlobs;
  publishers: Map<string, Publisher>;
  mailer: Mailer;
  /** Facebook OAuth client, or null when the app has no Meta credentials. */
  meta: MetaClient | null;
  /** Reads an owner-supplied page; absent when TAVILY_API_KEY is not configured. */
  sourceExtractor?: SourceExtractor;
  /** Runs the generation recovery pass and the scheduled-publishing sweep once, for the host's cron job. */
  maintenance?: () => Promise<void>;
}
