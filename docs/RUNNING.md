# Running locally

Needs Node 22+ and Docker.

    docker compose up -d          # Postgres 16 + pgvector, Redis
    npm install
    cp .env.example .env          # set JWT_SECRET, LLM_API_KEY
    npm run dev:api

The API development/start scripts automatically load the root `.env` when present. Existing environment variables take priority. On start the API applies `apps/api/migrations/*.sql` once each (tracked in `_migrations`). Without `DATABASE_URL` it falls back to an in-memory store. If `.env` already exists, edit it instead of copying over your credentials.

LLM: set `LLM_BASE_URL`, `LLM_API_KEY`, `LLM_MODEL` for any OpenAI-compatible API (OpenRouter, Groq, Gemini's OpenAI endpoint). Defaults to an OpenRouter free model (free models churn - list current ones at `GET https://openrouter.ai/api/v1/models` with your key; ids ending in `:free`). `LLM_TIMEOUT_MS` (default 30000) caps one request; `LLM_RETRIES` (default 3) retries 429/5xx/network errors with backoff. Every call is logged to `llm_usage` (model, tokens, latency, ok) and aggregated at `GET /usage`. Keep keys in `.env`, never commit them.

Embeddings: set `EMBEDDING_MODEL` (any OpenAI-compatible /embeddings model; falls back to the LLM base URL and key) to embed each finished post's topic. Stored per business in `content_embeddings` as a JSON vector with cosine similarity computed in JS - no pgvector needed at MVP scale, works on plain Postgres. Migration 0002 (pgvector + HNSW index) stays as the scale path and is NOT verified here (no Docker; PGlite has no pgvector). Redis/BullMQ (`REDIS_URL`) is likewise written but unverified in this environment - without it, post jobs run in-process.

Image storage: by default generated image bytes live in the `post_images` DB row. Set `IMAGE_STORAGE_DIR=/path/to/dir` to write bytes to disk instead (the row keeps metadata only; a failed disk write falls back to the DB copy). The directory needs its own backup - a deleted file means the image is gone.

## Web app (React + Vite)

    npm run demo:api     # terminal 1: API on :3000 with in-memory data, a scripted fake LLM and placeholder images (no keys)
    npm run dev:web      # terminal 2: http://localhost:5173 (proxies /api to the API; set API_URL to change)

Use `npm run dev:api` instead of the demo API for the real LLM/DB setup. Production: `npm run build:web` creates `apps/web/dist` (static files). Serve it behind the same host as the API under `/api`, or add CORS to the API.

### Optional separate AI worker

Default mode runs HTTP and job processing together. To separate them, configure the same `DATABASE_URL` and `REDIS_URL` for both processes, set `API_WORKER_MODE=external`, then run `npm run dev:api` and `npm run dev:worker` in separate terminals. For production, run `npm run build`, use the API workspace's `start` command and `npm run start:worker`. A separate process cannot use the memory/no-Redis fallback; startup validates this. Both roles serialize schema migrations on a dedicated Postgres session and close runtime resources on termination signals. Real Redis lifecycle and concurrent Postgres startup need environment integration verification.

Screens: sign-in/register (dark hero + form), dashboard (real counts, upcoming content, placeholders for engagement/followers/charts), business onboarding (intake form with country, offerings, audience, tone and notes; stepper + AI interview chat that knows the form answers; radial knowledge-graph view of what the AI learned), "creating your experience" (progress screen that generates the strategy after the interview), plan (one page: month calendar on the left showing how content is posted, strategy overview on the right, all entries table below; approving the strategy plans the calendar automatically), content studio (pipeline stepper, live progress, calendar ideas, post chat that asks topic, now-or-later and channel, with connect-account buttons marked coming soon, post cards showing channel and scheduled time, review screen), media (image generation with large preview and thumbnails), analytics (real stat cards, top posts ranked by engagement, AI usage per model; charts/audience/revenue marked coming soon), settings. Anything the backend cannot do yet is shown disabled with a "coming soon" pill, never with fake data.

### Design system (phase 6f: mockup redesign)
Indigo accent (#5b4bff), dark navy sidebar with icon+label nav (Dashboard, My Business, Strategy, Content Studio, Calendar, Media, Analytics, Settings), lavender page background, white rounded cards, Inter (self-hosted via @fontsource). Tokens are CSS variables at the top of `apps/web/src/shared/styles/index.css`. Shared pieces are in `apps/web/src/shared/ui/index.tsx` (Icon, Loading skeleton, Empty state, PageTitle, Soon pill). `apps/web/src/app/model/use-business-data.ts` loads all data for the selected business and polls while post agents work. Top bar: search (placeholder), business switcher, notifications (placeholder), account. Below 900px the sidebar becomes a left slide-out drawer (hamburger bar shows brand + current business; the drawer also holds the business switcher and account). Below 640px the calendar table becomes stacked cards. Motion: page fade, drawer slide, hover/press and progress transitions, all CSS and disabled under prefers-reduced-motion.

## API
- `POST /auth/register`, `POST /auth/login` -> `{ token }`. Both are rate limited per client IP: 10 login attempts per 15 minutes and 20 registrations per hour by default (`LOGIN_RATE_LIMIT`, `LOGIN_RATE_WINDOW_MINUTES`, `REGISTER_RATE_LIMIT`, `REGISTER_RATE_WINDOW_MINUTES`); over the limit returns 429 `too_many_attempts` with a `retry-after` header. The counters live in process memory, so they reset on restart and are per instance.
- `POST /auth/forgot-password` `{ email }` -> `202 { requested: true }`, always the same answer, so it never reveals whether an address has an account. `POST /auth/reset-password` `{ token, password }` sets a new password and burns the link; `POST /auth/verify-email` `{ token }` confirms the address. `GET /auth/me` -> `{ id, name, email, emailVerifiedAt }`, and `POST /auth/verify-email/resend` (signed in) sends a fresh confirmation link.
- Mail is plain SMTP from the environment: `SMTP_HOST`, `SMTP_PORT` (587), `SMTP_SECURE` (`true`, or implied by port 465), `SMTP_USER`, `SMTP_PASSWORD`, `MAIL_FROM`. Any provider that speaks SMTP works (Resend, SES, Gmail, a relay). With no `SMTP_HOST` the message is printed to the log instead of sent, so the reset link is visible during development; nothing provider-specific is wired in. `WEB_BASE_URL` (default `http://localhost:5173`) is the origin the reset and confirmation links point at. Reset links work once for an hour, confirmation links once for 24 hours; only a SHA-256 hash of each is stored.
- Registration records a confirmation but does not block sign-in until the address is confirmed. Making it blocking is a product decision, not a setting.
- `POST /businesses`, `GET /businesses` (Bearer token)
- `POST /businesses/:id/interview` -> `{ sessionId, question }`
- `POST /interviews/:sid/answer` `{ answer }` -> next `question`, or `{ done: true, profile }` after 6 answers
- `GET /businesses/:id/profile`
- `GET /businesses/:id/graph` -> the knowledge graph (nodes + edges) built from the intake form and interview answers; backfills for older profiles
- `POST /businesses/:id/strategy` (needs profile; 409 once approved), `GET .../strategy`, `POST .../strategy/approve`
- `POST /businesses/:id/calendar` `{ startDate: "YYYY-MM-DD", weeks?: 1-4 }` (needs approved strategy), `GET .../calendar`
- `PATCH /calendar/:entryId` (edit a draft entry), `POST /businesses/:id/calendar/approve`

- `POST /businesses/:id/posts` `{ request, channel?, publishAt?, evidence?: [{ id, url, observedAt, observation }] }` (needs approved strategy) -> 202, durable run queued; `GET .../posts`, `GET /posts/:id`. Up to 20 source cards, unique IDs, HTTP(S) URLs and ISO observation timestamps. Manual cards and automatically collected search excerpts remain unverified.
- `POST /posts/:id/approve|reject` (only when `draft_ready`), `POST /posts/:id/retry` (only when `failed`)
- `POST /posts/:id/regenerate` `{ feedback: "What should change and why" }` (3-4000 characters; draft-ready or rejected posts) creates a new attempt and preserves old versions. Existing images require review again. `GET /posts/:id/generations` returns the owner's attempt history, evidence/persona snapshots, per-round reviews and draft rationale.

Post pipeline: queued -> researching -> writing -> reviewing -> draft_ready. Market/culture agents supply analysis to the synthesis editor; creative works independently of their outputs. A fixed audience of 1-3 behavioral personas reviews draft 0, then three full review/revision rounds produce drafts 1-3. Each round evaluates the same draft across every persona. Editor rationale records how feedback was used. Invalid reviews are marked incomplete, never counted as approval. Audience cards without evidence are hypotheses; supplied observations remain unverified.

Optional automatic evidence: set `TAVILY_API_KEY` and `EVIDENCE_ALLOWED_DOMAINS` (1-5 relevant public domain names, comma-separated, no schemes or paths). Restart the API. Search uses a brief excerpt (up to 300 characters) and country, so do not include personal information in the search brief. It requests up to five results, filters/deduplicates them, and stores search excerpts with retrieval/publication provenance. It never downloads returned URLs. If search is disabled or fails, Generation history says so. Collection is search-based, not a guarantee of relevance, public permission, or independent source validation. Configure sources appropriate to the business, review excerpts before a study, and do not select individual profile sources. Adapter contract: [Tavily Search API](https://docs.tavily.com/documentation/api-reference/endpoint/search). No search dependency or account is required for manual-source mode.

The cultural auditor now inspects persona cards and each round's responses. Generation history shows findings, incomplete audits, score disagreement and model-judged persona consistency. The three-round limit is unchanged, including when issues remain. Scores and audit flags are diagnostics, not validated audience predictions.

For a human comparison study, follow `docs/evaluation/HUMAN-PILOT.md`, copy `docs/evaluation/ratings.template.json`, collect separate calibration and holdout responses, then run `npm run evaluate:audience -- path/to/ratings.json`. The empty template deliberately fails until real data exists. The product does not yet collect surveys or automatically calibrate personas.

Migration `0014_generation_runs.sql` adds durable attempts and checkpoints. With `DATABASE_URL`, startup and periodic recovery redispatch unfinished runs after process failure or enqueue failure. Worker leases prevent concurrent deliveries from writing over one another. Retries resume saved steps; a model call interrupted before checkpointing can repeat. With `REDIS_URL`, BullMQ retries failed jobs twice; without Redis jobs run in-process and failed attempts need manual Retry. Without Postgres all history is lost at restart. Generation history is visible from the Review screen, including rejected posts.

- `POST /posts/:pid/images` (post must be `draft_ready`; max 5 per post) -> draft image, `GET /posts/:pid/images`, `GET /images/:iid` (bytes), `POST /images/:iid/approve|reject`
- `GET /public/images/:iid?sig=...` serves one **approved** image without a token. The signature is an HMAC of the image id (`lib/media-signature.ts`, key derived from `JWT_SECRET`), so a link cannot be guessed or reused for another image. Set `PUBLIC_MEDIA_BASE_URL` to the origin the outside world reaches this API on (for example `https://api.example.com`); Instagram publishing needs it, and on localhost Meta cannot fetch anything.
- `GET /posts/:pid/export` (needs generated content) -> publish-ready zip: caption.txt, hashtags.txt, image-prompt.txt, meta.json, image-N-<status>.<ext>. Also an "Export" button on the review screen.
- `POST /posts/:pid/publish` (post must be approved) -> publishes through the channel's platform adapter when configured (`META_ACCESS_TOKEN` + `META_PAGE_ID` for Facebook Pages, `META_ACCESS_TOKEN` + `META_IG_USER_ID` for Instagram Business), otherwise marks it published manually; stores `publishedAt` + `externalUrl`. Instagram uses the two-step container flow with a signed `GET /public/images/:iid` link, so it needs `PUBLIC_MEDIA_BASE_URL`; without it Instagram fails with a clear error. A failed publish keeps the post approved and records the error.

Generated images are compressed before storage: resized to 1080px wide at most, re-encoded to JPEG at quality 82, EXIF orientation applied and metadata dropped (`lib/image-compress.ts`). Stored images are therefore smaller than what the provider returned, and everything downstream (the download route, the export zip, Meta) sees `image/jpeg`.

Scheduled publishing: a post created with `publishAt` is delivered by a sweep that runs every 30 seconds in the API process (not in the separate worker). It only publishes posts that are already approved, so a scheduled post the owner never approved simply waits. Each failed delivery increments `publish_attempts` (migration `0015_publish_attempts.sql`); after 3 failures the post keeps its approved status and error, and the sweep stops retrying it. Two API processes would both run the sweep and could publish the same post twice - run one API process, or add a claim column before scaling out.
- `PUT /posts/:pid/metrics` `{reach, likes, comments, shares, notes?}` (published posts only; upserts), `GET /posts/:pid/metrics`
- `GET /businesses/:id/insights` -> published posts ranked by engagement (likes + 2*comments + 3*shares + reach/100)
- `GET /usage` -> LLM usage totals per model (calls, tokens, errors) + 20 most recent calls

Learning loop: past top posts (topic + engagement) and similar past posts (embedding similarity > 0.8, "do not repeat the same angle") are injected into the research prompt of every new post. Metrics are manual until social APIs connect.

Images: the prompt is the writer's imagePrompt plus the brand colours and tone, with a no-text rule. Provider is an interface (`ImageProvider`). The Cloudflare Workers AI adapter (`@cf/black-forest-labs/flux-1-schnell`, 4 steps, JPEG) is used when `CLOUDFLARE_ACCOUNT_ID` and `CLOUDFLARE_API_TOKEN` are set; otherwise the server returns 502 `image_failed`. Select the model with `CLOUDFLARE_IMAGE_MODEL`: `@cf/black-forest-labs/flux-1-schnell` (default) or `@cf/black-forest-labs/flux-2-klein-4b` (FLUX.2, Apache-2.0, multipart API). `flux-2-dev` and `flux-2-klein-9b` are non-commercial and the server refuses to start with them. Cloudflare free plan: 10,000 Neurons per day (https://developers.cloudflare.com/workers-ai/platform/pricing/). FLUX.1 schnell is Apache-2.0, which allows commercial use (https://github.com/black-forest-labs/flux/blob/main/model_licenses/LICENSE-FLUX1-schnell). Images are stored as base64 in Postgres for now, which is fine for a start but should move to object storage before real traffic.

Approval rules: the strategy must be approved before a calendar is generated. Generated entries with an unknown channel or pillar, or outside the date window, are dropped. Approved entries can no longer be edited or regenerated.

## Verified vs not (phases 2 to 6)
Verified in automated tests: store contract on MemoryStore and on PGlite (real Postgres engine in WASM) over every migration except 0002 (pgvector); deterministic graph builder (intake + interview answers -> nodes/edges) and graph endpoint backfill; interview graph, strategy/calendar flow, routes and ownership checks with a mock LLM; OpenAI-compatible adapter against a fake fetch.

NOT verified: the web app in Firefox/Safari or on a phone (checked with desktop Chrome only); real keyboard typing in an automated Chrome run was flaky in the interview input, tests drive it with synthetic events; a real Cloudflare image call (adapter tested only against a fake fetch); the BullMQ adapter and worker against real Redis (tests use a fake queue); the docker-compose containers themselves; migration 0002 (pgvector extension, `brand_memory`, hnsw index) because PGlite here has no pgvector; the `pg` Pool/runtime path in `bootstrap/runtime.ts`; any real LLM call (no key yet), including whether a free model reliably returns valid profile JSON.
