#!/usr/bin/env node
/**
 * How much traffic this API takes before it starts to hurt.
 *
 * Point it at a copy you own: a local process, a container, a staging deployment. Never at the
 * live site, because the point is to find the breaking point and that is exactly what you do not
 * want to find in front of users.
 *
 *   node scripts/loadtest.mjs --url http://127.0.0.1:3100 --duration 20 --concurrency 20 --scenario mixed
 *
 * It registers one throwaway account (or signs in with --email/--password), then runs a fixed
 * number of workers for the duration, each firing the next request as soon as the previous one
 * answers, and prints throughput and latency percentiles per endpoint. Nothing is written to the
 * database except that one account and whatever the flow creates.
 */
import { parseArgs } from "node:util";

const { values: args } = parseArgs({
  options: {
    url: { type: "string", default: "http://127.0.0.1:3000" },
    duration: { type: "string", default: "15" },
    concurrency: { type: "string", default: "10" },
    scenario: { type: "string", default: "mixed" },
    email: { type: "string" },
    password: { type: "string" },
    think: { type: "string", default: "0" },
  },
});

const base = args.url.replace(/\/+$/, "");
const durationMs = Number(args.duration) * 1000;
const concurrency = Math.max(1, Number(args.concurrency));
const thinkMs = Math.max(0, Number(args.think));
const scenario = args.scenario;
if (!["read", "login", "wrong-login", "mixed", "public"].includes(scenario)) {
  console.error("--scenario must be public, read, login, wrong-login or mixed");
  process.exit(1);
}

const email = args.email ?? `load-${Date.now()}-${Math.random().toString(36).slice(2, 8)}@example.com`;
const password = args.password ?? "loadtest-password-123";

async function call(method, path, { token, body } = {}) {
  const started = performance.now();
  try {
    const res = await fetch(`${base}${path}`, {
      method,
      headers: {
        ...(body ? { "content-type": "application/json" } : {}),
        ...(token ? { authorization: `Bearer ${token}` } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
    });
    await res.arrayBuffer();
    return { status: res.status, ms: performance.now() - started };
  } catch (error) {
    return { status: 0, ms: performance.now() - started, error: error.message };
  }
}

const json = async (res) => (res.ok ? res.json() : Promise.reject(new Error(`${res.status} ${await res.text()}`)));

/** Signs in with the given account, or registers a throwaway one, and returns its token. */
const signed = scenario === "public" ? "" : await (async () => {
  if (args.email) {
    const res = await fetch(`${base}/api/auth/login`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email, password }),
    });
    return (await json(res)).token;
  }
  const res = await fetch(`${base}/api/auth/register`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ email, password, name: "Load test" }),
  });
  return (await json(res)).token;
})();

/** One business, so the read flow has something real to list. */
const needsBusiness = scenario === "read" || scenario === "mixed";
const businesses = needsBusiness ? await (await fetch(`${base}/api/businesses`, { headers: { authorization: `Bearer ${signed}` } })).json() : [];
let businessId = Array.isArray(businesses) ? businesses[0]?.id : undefined;
if (needsBusiness && !businessId) {
  const created = await fetch(`${base}/api/businesses`, {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${signed}` },
    body: JSON.stringify({ name: "Load test roastery", industry: "food", description: "A roastery for the load test." }),
  });
  businessId = (await created.json()).id;
}

const flow = {
  read: () => [
    ["GET /api/businesses", () => call("GET", "/api/businesses", { token: signed })],
    ["GET /api/businesses/:id/posts", () => call("GET", `/api/businesses/${businessId}/posts`, { token: signed })],
  ],
  login: () => [["POST /api/auth/login", () => call("POST", "/api/auth/login", { body: { email, password } })]],
  "wrong-login": () => [["POST /api/auth/login (wrong password)", () => call("POST", "/api/auth/login", { body: { email, password: "not-the-password" } })]],
  // No account, no token: the pages anyone can open. Use it to watch a deployment's own capacity
  // without signing in, which is also the only part a rate limiter does not shape.
  public: () => [
    ["GET /", () => call("GET", "/")],
    ["GET /api/health", () => call("GET", "/api/health")],
  ],
  mixed: () => [
    ["GET /api/businesses", () => call("GET", "/api/businesses", { token: signed })],
    ["GET /api/businesses/:id/posts", () => call("GET", `/api/businesses/${businessId}/posts`, { token: signed })],
    ["POST /api/auth/login", () => call("POST", "/api/auth/login", { body: { email, password } })],
  ],
};

const steps = flow[scenario]();
const samples = new Map(steps.map(([name]) => [name, []]));
const statuses = new Map();
let done = 0;
const stopAt = Date.now() + durationMs;

async function worker() {
  while (Date.now() < stopAt) {
    const [name, run] = steps[done % steps.length];
    const result = await run();
    done += 1;
    samples.get(name).push(result.ms);
    const key = `${name} → ${result.status || "network error"}`;
    statuses.set(key, (statuses.get(key) ?? 0) + 1);
    if (thinkMs) await new Promise((resolve) => setTimeout(resolve, thinkMs));
  }
}

const percentile = (sorted, p) => sorted[Math.min(sorted.length - 1, Math.floor((p / 100) * sorted.length))] ?? 0;
const round = (n) => Math.round(n * 10) / 10;

const startedAt = Date.now();
await Promise.all(Array.from({ length: concurrency }, worker));
const elapsed = (Date.now() - startedAt) / 1000;

const rows = [...samples].map(([name, list]) => {
  const sorted = [...list].sort((a, b) => a - b);
  return {
    endpoint: name,
    requests: sorted.length,
    rps: round(sorted.length / elapsed),
    p50: round(percentile(sorted, 50)),
    p95: round(percentile(sorted, 95)),
    p99: round(percentile(sorted, 99)),
    max: round(sorted[sorted.length - 1] ?? 0),
  };
});

const errors = [...statuses].filter(([key]) => !key.includes("→ 2")).map(([key, count]) => ({ key, count }));

console.log(`\n${scenario} · ${concurrency} workers · ${elapsed.toFixed(1)}s · ${done} requests · ${round(done / elapsed)} req/s\n`);
console.table(rows);
if (errors.length) console.table(errors);
console.log(JSON.stringify({ scenario, concurrency, seconds: round(elapsed), requests: done, rps: round(done / elapsed), endpoints: rows, errors }, null, 2));
