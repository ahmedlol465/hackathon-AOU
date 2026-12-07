/** Isolated local demo: scripted bilingual model, delayed real checkpoints, demo vector images. No service keys. */
import { createApp } from "./app.js";
import { makePostHandler } from "./modules/posts/ai/handler.js";
import { MemoryStore } from "./storage/index.js";
import { DemoModel, demoImages } from "./demo/fixture-model.js";

const store = new MemoryStore();
const llm = new DemoModel(Number(process.env.DEMO_STAGE_DELAY_MS ?? 1100));
const handler = makePostHandler(store, llm);
const port = Number(process.env.PORT ?? 3000);
const app = createApp({ store, config: { port, jwtSecret: "demo-secret-demo-secret" }, llm, images: demoImages, queue: { enqueue: async id => { setTimeout(() => void handler(id).catch(() => undefined), 300); } } });
app.listen(port, () => console.log(`mysm demo API on :${port} — scripted model and isolated memory data`));
