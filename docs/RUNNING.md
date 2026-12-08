# Running locally

Needs Node 22+ and Docker.

    docker compose up -d          # Postgres 16 + pgvector, Redis
    npm install
    cp .env.example .env          # set JWT_SECRET, LLM_API_KEY
    npm run dev:api

The API development/start scripts automatically load the root `.env` when present. Existing environment variables take priority. On start the API applies `apps/api/migrations/*.sql` once each (tracked in `_migrations`). Without `DATABASE_URL` it falls back to an in-memory store. If `.env` already exists, edit it instead of copying over your credentials.

Optional publishing schedules use separate date and time controls in the device's timezone. A requested publishing instant must be at least 30 minutes from the current time; both the interface and API enforce this. There is no minimum spacing between posts. Leaving both controls empty keeps scheduling optional. Publishing still follows the existing approval and connected-account workflow.

LLM: set `LLM_BASE_URL`, `LLM_API_KEY`, `LLM_MODEL` for any OpenAI-compatible API (OpenRouter, Groq, Gemini's OpenAI endpoint). Defaults to an OpenRouter free model (free models churn - list current ones at `GET https://openrouter.ai/api/v1/models` with your key; ids ending in `:free`). `LLM_TIMEOUT_MS` (default 30000) caps one request; `LLM_RETRIES` (default 3) retries 429/5xx/network errors with backoff. Every call is logged to `llm_usage` (model, tokens, latency, ok) and aggregated at `GET /usage`. Keep keys in `.env`, never commit them.

Embeddings: set `EMBEDDING_MODEL` (any OpenAI-compatible /embeddings model; falls back to the LLM base URL and key) to embed each finished post's topic. Stored per business in `content_embeddings` as a JSON vector with cosine similarity computed in JS - no pgvector needed at MVP scale, works on plain Postgres. Migration 0002 (pgvector + HNSW index) stays as the scale path and is NOT verified here (no Docker; PGlite has no pgvector). Redis/BullMQ (`REDIS_URL`) is likewise written but unverified in this environment - without it, post jobs run in-process.

Image storage: by default generated image bytes live in the `post_images` DB row. Set `IMAGE_STORAGE_DIR=/path/to/dir` to write bytes to disk instead (the row keeps metadata only; a failed disk write falls back to the DB copy). The directory needs its own backup - a deleted file means the image is gone.

## Web app (React + Vite)

### Dedicated local PostgreSQL on Windows

If PostgreSQL 17 is installed but you do not have the existing service's credentials, use `npm run db:start`. It creates a separate password-protected cluster under `.local/postgres`, listening only on `127.0.0.1:5433`, with database `mysm_local`. It never changes the installed service on port 5432. A generated password and the new `DATABASE_URL` are saved only in the ignored `.env`; all other existing environment settings are preserved. `PG_BIN` can override the PostgreSQL binary directory.

Use `npm run db:status` to check it and `npm run db:stop` to stop it safely. Run `npm run db:start` again after reboot. Stopping retains the data; deleting `.local/postgres` does not. Do not commit `.local` or `.env`.

The helper sets `SKIP_VECTOR=1` when the optional pgvector extension is unavailable. Standard project tables, checkpoint history and JSON-vector similarity still work. Once connected, the real API applies migrations with `npm run dev:api`; this mode uses real configured services, not demo accounts or scripted AI. Existing demo accounts are not copied into this new database.

Before starting the real API, supply `LLM_API_KEY` for AI generation. Optional Tavily search requires both its key and 1–5 allowed domains; leaving a key configured with an empty domain list is invalid. During the initial local database verification, search was disabled only in the running process, without changing the saved Tavily key. To run without search yourself, temporarily leave `TAVILY_API_KEY` empty; to enable it, complete `EVIDENCE_ALLOWED_DOMAINS`.

### Frontend and demo mode

Interview completion is explicit: after the sixth answer the UI shows “Building and saving your brand profile” until the server finishes. A saved profile produces a persistent “Interview complete” announcement, moves keyboard focus to it, and offers “Continue to marketing plan”. The next action waits for workspace refresh; a failed refresh retains the saved profile and retries without resubmitting the final answer. Interface copy supports Arabic and English.

Before the first strategy is created, **Edit details** lets the owner correct the profile summary, audience, tone, value propositions, competitors, goals and colours. Save validates the input, persists the edited profile and rebuilds its knowledge graph without another LLM call. The original interview transcript is retained; profiles record `editedByOwner`. Owner-reviewed audience/tone replace earlier intake values in the graph. Cancel and failed saves preserve the current saved profile. Profile edits are protected by ownership checks and rejected after a strategy exists.

Workspace creation starts the AI request immediately and displays a colourful, responsive animation for a minimum **20 seconds total**, counting real request and refresh time. A 5-second response leaves 15 seconds of presentation; a 25-second response adds no extra wait. The saved-strategy phase says it is preparing the workspace view rather than claiming the model is still generating. Existing strategies open immediately. Errors appear without an artificial delay; refresh retries reuse an already-saved strategy, and leaving cancels pending navigation. Motion respects reduced-motion preferences.

Each live interview question receives the real question/answer history and existing business details. If the model is unavailable, quota-limited, empty, or cannot produce a valid profile after repair, this session switches to labeled guided questions. Subsequent answers do not repeatedly call the failing provider. Only actual owner answers are saved; missing facts stay explicitly unspecified. Guided profiles carry `source: guided`, and transcript turns preserve their source/topic in the existing JSON storage, without a database migration. A redo can start a new AI interview once the provider is available; this fallback covers the interview, not downstream strategy/post generation.

    npm run demo:api     # terminal 1: API on :3000 with in-memory data, a scripted fake LLM and placeholder images (no keys)
    npm run dev:web      # terminal 2: http://localhost:5173 (proxies /api to the API; set API_URL to change)

Use `npm run dev:api` instead of the demo API for the real LLM/DB setup. Production: `npm run build:web` creates `apps/web/dist` (static files). Serve it behind the same host as the API under `/api`, or add CORS to the API.

### Optional separate AI worker

Default mode runs HTTP and job processing together. To separate them, configure the same `DATABASE_URL` and `REDIS_URL` for both processes, set `API_WORKER_MODE=external`, then run `npm run dev:api` and `npm run dev:worker` in separate terminals. For production, run `npm run build`, use the API workspace's `start` command and `npm run start:worker`. A separate process cannot use the memory/no-Redis fallback; startup validates this. Both roles serialize schema migrations on a dedicated Postgres session and close runtime resources on termination signals. Real Redis lifecycle and concurrent Postgres startup need environment integration verification.

Screens: bilingual authentication, a dashboard with actual record counts and content queue, guided business discovery, brand profile and knowledge graph, strategy and month/week/list calendar, focused content brief, Live Generation Workspace, media library, recorded analytics and account/workspace settings. Country and business description are required. Optional publishing time is a saved preference; no scheduler is implied.

### Creative Intelligence Studio design system

Charcoal (#242820), ivory (#F7F6F1), vermilion (#E95129), lime (#E2EDB1) and forest (#265D48). Tokens live in `apps/web/src/shared/styles/index.css`; generation and media styles are separate files. Inter, Fraunces and IBM Plex Sans Arabic are self-hosted. Arabic reverses the shell and uses logical spacing; original content remains in its generated language. Mobile uses a drawer, stacked content and contained horizontal tabs/tables. Motion respects reduced-motion preferences.

Content requests immediately open the returned post ID. The workspace reads owned post/generation snapshots about every two seconds, cancels stale requests, backs off on connection failures and confirms terminal results before stopping. It displays 18 saved checkpoints and individual persisted persona reviews. You can pin an attempt/round or follow the latest results; final V3 has no fourth audience review. Interface language, account-scoped navigation and an unfinished brief survive navigation; the job continues independently. Approving a post and publishing remain separate actions.

For the isolated bilingual demo, `DEMO_STAGE_DELAY_MS` (default 1100) delays scripted agent replies so saved checkpoints are inspectable. This setting applies only to `npm run demo:api`. Demo storage is in memory and resets with the process. Images are original local SVG fixtures; real providers are not called.



## Addresses

Every screen has its own path, so a refresh stays where you are and a link opens the thing it names:

- `/` dashboard, `/plan`, `/studio`, `/media`, `/analytics`, `/settings`, `/business` (no business in the address yet)
- `/b/<businessId>/<page>` the same screens inside one business
- `/b/<businessId>/posts/<postId>` opens that post's review straight from a link
- `/reset-password?token=...` and `/verify-email?token=...` are the pages the emails point at

The router is `apps/web/src/app/router.ts` (no routing library: seven screens, no nested layouts). Because the paths are real paths, a static host must serve `index.html` for unknown paths (SPA fallback); Vite's dev server already does. Back and forward work, and an unknown path falls back to the dashboard.

## API
- `POST /auth/register`, `POST /auth/login` -> `{ token }`. Both are rate limited per client IP: 10 login attempts per 15 minutes and 20 registrations per hour by default (`LOGIN_RATE_LIMIT`, `LOGIN_RATE_WINDOW_MINUTES`, `REGISTER_RATE_LIMIT`, `REGISTER_RATE_WINDOW_MINUTES`); over the limit returns 429 `too_many_attempts` with a `retry-after` header. The counters live in the `rate_limit_counters` table (migration `0018_rate_limits.sql`), so a restart or a second API instance keeps counting the same client. Each limiter has its own key (`login:`, `register:`, `sensitive:`), so one route cannot use up another's budget. If the counter table cannot be reached the request is allowed and the failure is logged, rather than locking everyone out.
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

Connecting a page from inside the app (no token copied by hand): set `META_APP_ID` and `META_APP_SECRET` (and `META_GRAPH_VERSION` if you are not on `v21.0`). In the Facebook app, add `PUBLIC_MEDIA_BASE_URL + /integrations/meta/callback` as an allowed redirect URI and enable the Facebook Login product with `pages_show_list`, `pages_manage_posts`, `pages_read_engagement`, `instagram_basic`, `instagram_content_publish`. Then Settings -> Channels -> Connect Facebook: the browser goes to Facebook, comes back to `/integrations/meta/callback`, and the pages the person administers are stored with their own page tokens. `GET /integrations/meta/pages` lists them, `POST /integrations/meta/connections` `{ businessId, connectionId }` links one to a business, `DELETE /integrations/meta/connections/:cid` unlinks it, `GET /businesses/:id/integrations` says what a business has. Page tokens are encrypted (AES-256-GCM, `lib/secret-box.ts`) before storage; the `state` of the round trip is signed and expires in ten minutes. Publishing prefers the business's own connection and falls back to `META_ACCESS_TOKEN` / `META_PAGE_ID` / `META_IG_USER_ID` when there is none.

Generated images are compressed before storage: resized to 1080px wide at most, re-encoded to JPEG at quality 82, EXIF orientation applied and metadata dropped (`lib/image-compress.ts`). Stored images are therefore smaller than what the provider returned, and everything downstream (the download route, the export zip, Meta) sees `image/jpeg`.

Scheduled publishing: a post created with `publishAt` is delivered by a sweep that runs every 30 seconds in the API process (not in the separate worker). It only publishes posts that are already approved, so a scheduled post the owner never approved simply waits. Each failed delivery increments `publish_attempts` (migration `0015_publish_attempts.sql`); after 3 failures the post keeps its approved status and error, and the sweep stops retrying it. The sweep takes each post with a claim (`posts.publish_claimed_at` / `publish_claimed_by`, migration `0017_publish_claim.sql`) written in the same statement that selects it, so several API processes can run the sweep and a due post is still published once. A claim older than five minutes belongs to a process that died mid-publish and is taken again; a published post no longer matches, so it is never re-sent.
- `PUT /posts/:pid/metrics` `{reach, likes, comments, shares, notes?}` (published posts only; upserts), `GET /posts/:pid/metrics`
- `GET /businesses/:id/insights` -> published posts ranked by engagement (likes + 2*comments + 3*shares + reach/100)
- `GET /usage` -> LLM usage totals per model (calls, tokens, errors) + 20 most recent calls, scoped to the caller's own businesses; `GET /businesses/:id/usage` does the same for one business (404 if it is not the caller's). Each call is recorded against the business that caused it (`llm_usage.business_id`, migration `0020_usage_business.sql`), carried through async context (`lib/usage-context.ts`), so one tenant never sees another tenant's numbers.

Learning loop: past top posts (topic + engagement) and similar past posts (embedding similarity > 0.8, "do not repeat the same angle") are injected into the research prompt of every new post. Metrics are manual until social APIs connect.

Images: the prompt is the writer's imagePrompt plus the brand colours and tone, with a no-text rule. Provider is an interface (`ImageProvider`). The Cloudflare Workers AI adapter (`@cf/black-forest-labs/flux-1-schnell`, 4 steps, JPEG) is used when `CLOUDFLARE_ACCOUNT_ID` and `CLOUDFLARE_API_TOKEN` are set; otherwise the server returns 502 `image_failed`. Select the model with `CLOUDFLARE_IMAGE_MODEL`: `@cf/black-forest-labs/flux-1-schnell` (default) or `@cf/black-forest-labs/flux-2-klein-4b` (FLUX.2, Apache-2.0, multipart API). `flux-2-dev` and `flux-2-klein-9b` are non-commercial and the server refuses to start with them. Cloudflare free plan: 10,000 Neurons per day (https://developers.cloudflare.com/workers-ai/platform/pricing/). FLUX.1 schnell is Apache-2.0, which allows commercial use (https://github.com/black-forest-labs/flux/blob/main/model_licenses/LICENSE-FLUX1-schnell). Images are stored as base64 in Postgres for now, which is fine for a start but should move to object storage before real traffic.

Approval rules: the strategy must be approved before a calendar is generated. Generated entries with an unknown channel or pillar, or outside the date window, are dropped. Approved entries can no longer be edited or regenerated.

## Verified vs not (phases 2 to 6)
Verified in automated tests: store contract on MemoryStore and on PGlite (real Postgres engine in WASM) over every migration except 0002 (pgvector); deterministic graph builder (intake + interview answers -> nodes/edges) and graph endpoint backfill; interview graph, strategy/calendar flow, routes and ownership checks with a mock LLM; OpenAI-compatible adapter against a fake fetch.

NOT verified: the web app in Firefox/Safari or on a phone (checked with desktop Chrome only); real keyboard typing in an automated Chrome run was flaky in the interview input, tests drive it with synthetic events; a real Cloudflare image call (adapter tested only against a fake fetch); the BullMQ adapter and worker against real Redis (tests use a fake queue); the docker-compose containers themselves; migration 0002 (pgvector extension, `brand_memory`, hnsw index) because PGlite here has no pgvector; the `pg` Pool/runtime path in `bootstrap/runtime.ts`; any real LLM call (no key yet), including whether a free model reliably returns valid profile JSON.
