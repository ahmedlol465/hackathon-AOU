import { existsSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { createApp } from "./app.js";
import { createRuntime } from "./bootstrap/runtime.js";
import { createWebApp } from "./http/web-app.js";

/**
 * Production entry: the API and the built web app in one Node process.
 *
 * For hosts that give one process and no worker (shared Node hosting, a container, a small VM).
 * The host's cron job calls /internal/sweep so scheduled publishing and generation recovery keep
 * running while the process is asleep between requests.
 *
 * No top-level await here: hosts that start the app with require() cannot load an ES module graph
 * that has it, and this file is what those hosts point at.
 */
const webDirectory = process.env.WEB_DIST_DIR || fileURLToPath(new URL("../../web/dist/", import.meta.url));

async function main() {
  if (!existsSync(join(webDirectory, "index.html"))) throw new Error(`No web build at ${webDirectory}. Run npm run build before starting.`);
  const runtime = await createRuntime("embedded");
  const { port } = runtime.context.config;
  const server = createWebApp(createApp(runtime.context), webDirectory)
    .listen(port, () => console.log(`mysm on :${port}, serving ${webDirectory}`));
  for (const signal of ["SIGINT", "SIGTERM"] as const) process.once(signal, () => { server.close(() => { void runtime.close(); }); });
  server.once("error", (error) => { console.error("HTTP server failed", error.message); process.exitCode = 1; void runtime.close(); });
}

void main().catch((error) => {
  console.error("Startup failed:", error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
