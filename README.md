# Sanad — Manage your social media

An AI marketing workspace: business onboarding, strategy and calendar, then post creation with evidence, cultural checks and three rounds of audience feedback.

## Start reading

- [Code map / دليل قراءة الكود](docs/CODEMAP.md): where to start and which file to change.
- [Architecture](docs/ARCHITECTURE.md): backend modules, frontend features, runtime boundaries and generation lifecycle.
- [Architecture decision](docs/decisions/0001-modular-application.md): why this organization fits the current project.
- [Running locally](docs/RUNNING.md): environment, services and API endpoints.
- [Human evaluation pilot](docs/evaluation/HUMAN-PILOT.md): experimental protocol and analysis command.

## Quick demo

Requires Node.js 22+ and npm. From the repository root:

```sh
npm install
npm run demo:api
```

In a second terminal:

```sh
npm run dev:web
```

Open http://localhost:5173. The demo uses memory storage, scripted model replies and placeholder images. For real services, configure `.env` and use `npm run dev:api`; the API automatically loads the root `.env`. See [setup](docs/RUNNING.md).

## Repository layout

```text
apps/api/src/          Backend TypeScript: modules, AI workflows, providers, storage, jobs
apps/api/tests/        Backend tests and scripted test fixtures
apps/api/migrations/   Versioned SQL migrations
apps/web/src/          React app shell, feature modules and shared infrastructure
apps/web/tests/        Frontend unit tests
apps/web/e2e/          Full browser-component flow against the real HTTP API
packages/shared/src/  Domain schemas/types shared by backend and frontend
scripts/              Cleanup, structure checks and study analysis
docs/                 Reading map, setup, architecture and evaluation protocol
```

Edit `src`, not `dist`. JavaScript, source maps and `.d.ts` files inside `dist` are generated build outputs. Editor settings hide generated files from Explorer/search; they are still available for deployment and debugging.

## Commands

| Command | Purpose |
| --- | --- |
| `npm run typecheck` | Check all source, scripts and tests; writes no output |
| `npm test` | Run tests directly against TypeScript sources; no service credentials required |
| `npm run lint` | Check source style and correctness |
| `npm run check:structure` | Reject generated/test files in `src` and source imports of tests |
| `npm run check` | Structure, typecheck, lint and all tests |
| `npm run build` | Build shared package, API and web |
| `npm run build:server` | Build shared package and API into their `dist` directories |
| `npm run build:web` | Build shared package and Vite web output |
| `npm run dev:worker` | Run the standalone AI worker (requires shared Postgres and Redis) |
| `npm run start:worker` | Run its compiled production entry point |
| `npm run clean` | Remove only verified generated outputs/cache; preserve source and `.env` |
| `npm run evaluate:audience -- ratings.json` | Analyze a real human evaluation dataset |
| `npx tsx scripts/serve-local.mjs` | A throwaway copy of the API over an in-process Postgres, with a mock model, for measuring and poking at |
| `node scripts/loadtest.mjs --url …` | Load a copy you own and print throughput and latency percentiles |

### How much traffic it takes

Measure a copy, never the live site: the point of a load test is to find the breaking point, and that is the one thing you do not want to find in front of users.

```bash
npx tsx scripts/serve-local.mjs &                  # http://127.0.0.1:3100
node scripts/loadtest.mjs --url http://127.0.0.1:3100 --duration 20 --concurrency 50 --scenario read
```

`--scenario` is `public` (no account, the pages anyone can open), `read`, `login`, `wrong-login` or `mixed`. Each run registers one throwaway account, drives a fixed number of workers for the duration, and prints requests per second and p50/p95/p99 per endpoint. Sign-in is limited per address, so measuring it with `WIDE_LIMITS=1 npx tsx scripts/serve-local.mjs` measures the key derivation rather than the limiter.

Sign-in is the expensive request: each one derives a key, so it costs tens of milliseconds of CPU where a read costs a millisecond. Reads scale with the process; sign-ins are bounded by CPU.

## Current scope

The AI workflow uses Node.js/TypeScript and LangGraph to call external models. Development defaults to embedded HTTP + job processing. Set `API_WORKER_MODE=external`, configure Postgres/Redis, and run the API and worker separately when independent job capacity is needed. Product modules and the existing three-round flow stay the same in either mode.

Generation retains attempts, source/persona snapshots, draft versions, cultural audit findings and per-round diagnostics. Queued jobs use durable checkpoints and renewable leases when Postgres is configured. Source collection is optional and restricted to configured domains. Simulated audience judgments remain hypotheses; no live human accuracy study has been completed. See [architecture limits](docs/ARCHITECTURE.md#limits).
