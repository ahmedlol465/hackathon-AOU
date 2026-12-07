import { createApp } from "./app.js";
import { createRuntime } from "./bootstrap/runtime.js";

const mode = process.env.API_WORKER_MODE ?? "embedded";
if (mode !== "embedded" && mode !== "external") throw new Error("API_WORKER_MODE must be embedded or external");
const runtime = await createRuntime(mode === "external" ? "api" : "embedded");
const server = createApp(runtime.context).listen(runtime.context.config.port, () => console.log(`API on :${runtime.context.config.port}`));
for (const signal of ["SIGINT", "SIGTERM"] as const) process.once(signal, () => {
  server.close(() => { void runtime.close(); });
});
server.once("error", (error) => { console.error("HTTP server failed", error.message); process.exitCode = 1; void runtime.close(); });
