import { createApp } from "./app.js";
import { loadConfig } from "./lib/config.js";
import { MemoryStore } from "./store.js";

const config = loadConfig();
createApp(new MemoryStore(), config).listen(config.port, () => console.log(`api on :${config.port}`));
