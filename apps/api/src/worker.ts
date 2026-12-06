import { createRuntime } from "./bootstrap/runtime.js";

const runtime = await createRuntime("worker");
console.log("Post-generation worker started");
for (const signal of ["SIGINT", "SIGTERM"] as const) process.once(signal, () => { void runtime.close(); });
