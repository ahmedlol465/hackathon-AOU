import { existsSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { createApp } from "./app.js";
import { createRuntime } from "./bootstrap/runtime.js";
import { createStartupGate } from "./http/startup-gate.js";
import { createWebApp } from "./http/web-app.js";
import { loadConfig } from "./lib/config.js";

/**
 * Production entry: the API and the built web app in one Node process.
 *
 * For hosts that give one process and no worker (shared Node hosting, a container, a small VM).
 * The host's cron job calls /internal/sweep so scheduled publishing and generation recovery keep
 * running while the process is asleep between requests.
 *
 * No top-level await here: hosts that start the app with require() cannot load an ES module graph
 * that has it, and this file is what those hosts point at.
 *
 * The port opens first and the database is connected afterwards. A launcher wakes a sleeping app
 * with a request and gives it a few seconds to listen, and connecting to Postgres plus running the
 * migrations takes longer than that; listening first is what stops a cold start from hanging.
 * Anything that arrives while the app is still being composed gets a 503 "starting", which the
 * cron and the browser both retry, instead of a dropped connection.
 */
const webDirectory = process.env.WEB_DIST_DIR || fileURLToPath(new URL("../../web/dist/", import.meta.url));

async function main() {
  if (!existsSync(join(webDirectory, "index.html"))) throw new Error(`No web build at ${webDirectory}. Run npm run build before starting.`);
  const { port } = loadConfig();
  const gate = createStartupGate(port);
  await gate.listen();
  console.log(`mysm on :${port}, starting`);

  let runtime: Awaited<ReturnType<typeof createRuntime>> | undefined;
  for (const signal of ["SIGINT", "SIGTERM"] as const) process.once(signal, () => gate.server.close(() => { void runtime?.close(); }));
  gate.server.once("error", (error) => { console.error("HTTP server failed", error.message); process.exitCode = 1; void runtime?.close(); });

  try {
    runtime = await createRuntime("embedded");
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.error("Startup failed:", message);
    // Stay on the port and keep answering, so the failure is visible and the next request after the
    // host puts this process to sleep tries the start again, rather than hanging a client.
    gate.fail(message);
    process.exitCode = 1;
    return;
  }

  gate.handOver(createWebApp(createApp(runtime.context), webDirectory));
  console.log(`mysm ready on :${port}, serving ${webDirectory}`);
}

void main().catch((error) => {
  console.error("Startup failed:", error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
