# Deploying with real services

This walks you from a fresh checkout to the app running against real Postgres (with pgvector) and Redis on your own machine or a small server. It assumes the compose file in this repo. Plain steps, with a check after each one so you know it worked before moving on.

Honest note: this guide was written in a build environment without Docker, so the app-side behavior (migrations, env fallback, queue wiring) is tested, but the exact Docker commands below were not run there. They are standard Docker Compose usage; if a step's check fails, see Troubleshooting at the bottom.

## What you need

- Docker with the Compose plugin (`docker compose version` should print something)
- Node.js 22 or newer
- An LLM key. The cheapest start is a free OpenRouter key (https://openrouter.ai): create an account, make an API key, and keep the default free model in `.env`. Any OpenAI-compatible provider works.

## 1. Start Postgres and Redis

From the repo root:

    docker compose up -d

This starts two containers: Postgres 16 with the pgvector extension, and Redis 7. Data survives restarts in a Docker volume called `pgdata`.

Check both are healthy:

    docker compose ps

You want `postgres` showing `(healthy)` and `redis` showing `running`. Postgres can take 10-20 seconds on first start while it initializes.

The ports are bound to `127.0.0.1` only, so nothing outside your machine can reach the database. The default password (`aou_dev_password`) is fine for local dev. For anything reachable by other people, change `POSTGRES_PASSWORD` in `docker-compose.yml` and the password in `DATABASE_URL` to match.

## 2. Configure the environment

    cp .env.example .env

Open `.env` and set at least:

- `JWT_SECRET` - any long random string. `openssl rand -hex 32` makes one.
- Either `LLM_PROVIDERS_JSON` or legacy `LLM_API_KEY`, `LLM_BASE_URL` and `LLM_MODEL`.

A route pool can hold one or more OpenAI-compatible providers. Store the route list in the private `LLM_PROVIDERS_JSON` environment value, for example:

    LLM_PROVIDERS_JSON=[{"id":"provider-1","adapter":"openai-compatible","baseUrl":"https://provider.example/v1","model":"provider/model","apiKey":"<API_KEY>"}]

A single route object works; an empty value or `[]` falls back to the legacy single-key settings. `DATABASE_URL` already matches the compose file. To use the job queue (recommended, see step 4), also add:

    REDIS_URL=redis://127.0.0.1:6379

`.env` is git-ignored. Never commit real keys.

## 3. Install and start the API

    npm install
    npm run dev:api

The API script automatically loads the root `.env` when present. On startup it connects to Postgres and applies any migrations it has not run yet, once each, recorded in a `_migrations` table. There is nothing separate to run.

Check migrations landed - in a second terminal:

    docker compose exec postgres psql -U aou -d aou -c "SELECT name FROM _migrations ORDER BY name;"

You should see one row for each applied file in `apps/api/migrations`, including `0014_generation_runs.sql`. A deliberately skipped migration is not listed.

Check pgvector is live (migration 0002 creates the extension):

    docker compose exec postgres psql -U aou -d aou -c "SELECT extname FROM pg_extension;"

The list should include `vector`.

If 0002 fails because the database has no pgvector (for example you pointed `DATABASE_URL` at a plain Postgres instead of the compose one), start the API with `SKIP_VECTOR=1` in the environment to skip it. Embeddings still work without pgvector at current scale: vectors are stored as JSON and compared in JS. 0002 is the scale-up path for later.

## 4. Verify the job queue (BullMQ + Redis)

With `REDIS_URL` set, post generation runs through a BullMQ queue: jobs survive API restarts and retry twice with backoff. Without it, the API logs `REDIS_URL not set: running post jobs in-process` and runs the same work inline - fine for a quick look, not for real use.

Check Redis answers:

    docker compose exec redis redis-cli PING

Expect `PONG`.

Check the API picked the queue up: after restarting `npm run dev:api` with `REDIS_URL` set, the warning line above should NOT appear. To see a job flow through, create a post in the UI (Content Studio, then "Create post"); the post card should move from working to "Ready for review" on its own within a minute, with no request from you - that is the worker finishing the job.

## 5. Run the web app

For development:

    npm run dev:web

Then open http://localhost:5173. Vite proxies `/api` to the API on port 3000.

For a production-style run:

    npm run build:web

This writes static files to `apps/web/dist`. Serve them from any static host or reverse proxy, and route `/api` on the same origin to the API (or set `API_URL` before building to point elsewhere).

## 6. End-to-end smoke test

Ten minutes, proves the whole loop with real services:

1. Register an account and create a business.
2. Finish the interview (6 answers) - profile generates.
3. Generate a strategy and approve it.
4. Generate a calendar and approve it.
5. In Content Studio, create a post, wait for "Ready for review", generate an image (needs the Cloudflare keys in `.env`, or skip this), approve the post.
6. Publish it. With no Meta keys it just marks the post published - that is expected.
7. Enter results on the published card (reach, likes, notes) and save.
8. Open Analytics: your numbers should appear in the stat cards and Top posts.

If all eight work, the deployment is good.

## Troubleshooting

- **`docker compose ps` shows postgres `unhealthy` or restarting**: read the logs with `docker compose logs postgres`. Most often the port is taken - stop whatever else uses 5432, or change the left side of the port mapping in `docker-compose.yml` and in `DATABASE_URL`.
- **API says it cannot connect to the database**: confirm you loaded `.env` (`echo $DATABASE_URL`) and that Postgres is healthy (step 1).
- **LLM calls fail with 401**: check the route's key and model in `LLM_PROVIDERS_JSON`, or the legacy `LLM_API_KEY` / `LLM_MODEL`. A 429 cools that route and tries another healthy route; if all routes are throttled, the generation remains queued until the earliest retry time.
- **Posts stay in "working" forever**: check the API log. Without `REDIS_URL` a failed in-process job is not retried after a restart; with it, BullMQ retries twice and then keeps the failed job in Redis for inspection.
- **Start over clean**: `docker compose down -v` removes the containers and ALL data, then `docker compose up -d` and restart the API to re-run migrations from scratch.
