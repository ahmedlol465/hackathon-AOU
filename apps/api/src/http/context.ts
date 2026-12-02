import type { Config } from "../lib/config.js";
import type { ImageProvider } from "../images.js";
import type { LLMProvider } from "../llm.js";
import type { ImageBlobs } from "../media.js";
import type { Publisher } from "../publishers.js";
import type { PostQueue } from "../queue.js";
import type { Store } from "../store.js";

/** Everything the HTTP layer depends on. Each field is an interface, so tests and main.ts inject their own. */
export interface AppContext {
  store: Store;
  config: Config;
  llm: LLMProvider;
  queue: PostQueue;
  images: ImageProvider;
  blobs: ImageBlobs;
  publishers: Map<string, Publisher>;
}
