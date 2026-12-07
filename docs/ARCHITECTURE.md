# Architecture

The implementation decision is a modular application with optional independent HTTP and AI-worker processes. The frontend is organized by feature. See [the decision and tradeoffs](decisions/0001-modular-application.md) and the [Arabic reading map](CODEMAP.md).

## Runtime boundaries

```mermaid
flowchart LR
  React[React feature] --> Client[Feature API client]
  Client --> HTTP[Node HTTP API]
  HTTP --> Module[Router → Service → Repository]
  Module --> DB[(Postgres)]
  Module --> Queue[(Redis / BullMQ)]
  Queue --> Worker[Node AI worker]
  Worker --> Graph[LangGraph pipeline]
  Graph --> Models[Model / search providers]
  Graph --> DB
  HTTP --> React
```

Node/TypeScript orchestrates the agents; external providers perform model inference. The server does not load model weights or train them locally. API and worker use the same codebase/contracts/database; they can run together for development or separately when jobs need independent capacity.

## Backend source map

```text
apps/api/src/
  main.ts                        HTTP entry point and graceful shutdown
  worker.ts                      Standalone background-worker entry point
  app.ts                         Express composition, accepts one dependency object
  bootstrap/runtime.ts           Configures real providers/storage/jobs; owns cleanup
  modules/
    register.ts                  Public auth routes, then one authentication boundary
    auth/                        Accounts and authentication
    business/                    Business, profiles, interview and knowledge graph
    planning/                    Strategy/calendar operations and AI generation
    posts/
      posts.module.ts            Wires repository → service → router
      posts.router.ts            Params, Zod input validation and HTTP output
      posts.service.ts           Ownership and product rules; no Express dependency
      posts.repository.ts        Narrow persistence capabilities for the module
      ai/
        handler.ts               Leased job handler and context snapshot
        generation/graph.ts      Agent graph and three audience rounds
        generation/evidence.ts   Optional bounded public-source search
        generation/diagnostics.ts  Within-draft diagnostics
        generation/repository.ts   Durable generation-run storage contract
        generation/recovery.ts    Redispatch backlog/expired work
    media/                       Image creation, bytes and image approval
    publishing/                  Publishing and ZIP export
    learning/                    Metrics and business insights
    usage/                       Model-usage summary
    evaluation/                  CLI human-pilot analysis; no HTTP endpoint
  core/                          Application errors and ownership policy
  http/                          Transport context, validation/async wrapper, error mapping
  providers/                     LLM, embeddings, images, blobs and publishers
  storage/
    contracts.ts                 Persistence contracts
    select-repository.ts         Restricts/binds store methods per module
    memory-store.ts              Memory implementation for demo/tests
    postgres/                    SQL schema, PgStore, migrations and startup lock
  jobs/post-queue.ts              BullMQ adapter, inline test queue and lifecycle
  lib/                           Config, passwords, JSON parsing and ZIP helpers
```

Every HTTP-facing module has a module factory, router, service and repository. Module factories are the only feature-level wiring points. Routers validate transport input and call services; services own product decisions and enforce ownership even when invoked outside HTTP. Repositories expose only selected storage operations, bound to the adapter's state. They do not create extra database connections or duplicate domain records. SQL and memory adapters remain centralized so cross-record transactions, such as post-plus-run creation, stay atomic.

Providers own external protocols. `core` and `lib` have no Express dependency. Authentication runs once before protected module routers; authorization remains in services. The async route wrapper forwards rejected promises to one error handler. Unexpected storage failures return a generic `internal_error`, while known application errors preserve public status/code contracts.

`app.ts` has no provider selection or connections. Tests pass a dependency object; `bootstrap/runtime.ts` selects production adapters. Importing a service or an app factory does not start the server or connect to Redis/Postgres.

## Frontend source map

```text
apps/web/src/
  main.tsx
  app/
    App.tsx                      Application composition
    AppShell.tsx                 Sidebar/header/mobile drawer and content slot
    WorkspaceRouter.tsx          Selects the active workspace screen
    navigation.ts                Navigation metadata
    model/use-workspace.ts       Session, account switch, selected business, navigation
    model/use-business-data.ts   Cross-feature loading/polling and stale-response guards
  features/
    auth/                        Auth screen and auth.api.ts
    business/                    Onboarding, interview, graph, business.api.ts
    planning/                    Strategy/calendar screens and planning.api.ts
    posts/                       Studio, review, history, chat and posts.api.ts
    media/                       Gallery/image card and media.api.ts
    publishing/                  Publishing/export API client
    analytics/                   Performance screen and analytics.api.ts
    dashboard/, settings/        Workspace pages
  shared/
    api/http.ts                  JSON/binary transport and error mapping
    auth/session.ts              Session storage
    hooks/useAction.ts           Shared action state
    model/workspace.ts           Shared view data and workflow selectors
    ui/                          General components/icons and prerequisite screen
    styles/                      Shared theme and styles
```

Each feature owns its screens, components and API client. The app layer imports public feature components and coordinates them. A feature never imports app code; shared code never imports features or app code. Cross-feature consumers use the other feature's public `index.ts` or explicit `<feature>.api.ts`. All `fetch` mechanics and session-token attachment live in the shared transport. Product/data contracts remain in `packages/shared/src`, split by domain; the shared package's `index.ts` only re-exports them.

Workspace navigation currently selects views in React state, preserving the existing flow; it is not URL routing. Introducing deep links/browser-history routes is a separate behavior change. Local feature forms keep local React state. Account-level coordination is in `useWorkspace`, including rejecting late responses after logout and resetting automatic business selection for the next account.

## Follow a post request

1. `features/posts/PostChat.tsx` calls `posts.api.ts`, which uses the shared HTTP client.
2. The posts router validates input; its service checks ownership/strategy and asks the module repository to create the post/run transactionally.
3. The service dispatches the persisted run without waiting for Redis reconnection.
4. The AI worker's handler claims a lease and runs `modules/posts/ai/generation/graph.ts`.
5. Nodes and individual persona verdicts save durable checkpoints.
6. Completion commits the run and current post content together; frontend polling refreshes the card and history.

## Generation lifecycle

`Post` owns current content/approval. `GenerationRun` owns one attempt's inputs, next step, source/persona snapshots, drafts, reviews and audits, stored as typed JSON in `generation_runs`.

The graph collects optional evidence, analyzes market/culture, generates an independent creative idea, freezes 1–3 behavioral personas, audits those cards, and synthesizes draft 0. Each of exactly three rounds reviews one frozen draft across all personas, audits those responses, then revises. Drafts 0–3 remain available; there is no fourth audience/final-draft review. Creative receives the brand/brief/owner feedback without market/culture outputs. Invalid synthesis fails the run; malformed verdicts/audits are explicitly incomplete.

Sources are manual observations or up to five search excerpts per attempt from 1–5 configured domains, within a 20-source budget. Search records provenance, deduplicates allowed HTTPS URLs and never downloads returned pages. Missing/failed search remains explicit. Source references are validated, unsupported personas disclose assumptions, and sources are not independently verified.

Cultural audits flag stereotypes, unsupported inferences and contradictions with fixed persona goals. Findings reach the editor without guaranteeing bias removal. Disagreement, repeated opinions and model-judged consistency are simulation diagnostics; they do not establish real audience accuracy. A changed opinion on a revised draft is not automatically drift. The human-pilot protocol and analysis tool remain separate from generation.

Regeneration starts a new attempt with owner feedback, retains previous attempts and marks earlier images rejected for re-review. Retry resumes the same attempt at its checkpoint.

## Jobs, process lifecycle and database startup

The default embedded mode runs HTTP and job processing together, with an in-process fallback when Redis is absent. With `API_WORKER_MODE=external`, the API only enqueues; `worker.ts` processes jobs. Both separate roles require Postgres and Redis. Worker leases last 60 seconds and renew every 15 seconds; writes require the current token and an unexpired lease. Recovery redispatches queued/expired work every 30 seconds. A separate sweep in the API process publishes approved posts whose scheduled time has arrived; failed deliveries are counted on the post and abandoned after three attempts. Recovery runs in whichever process owns generation; the publish sweep runs only in the HTTP role. A provider call interrupted before checkpointing may repeat.

The runtime owns worker/queue/pool/timer cleanup; entry points invoke it on termination signals. API and worker can boot together: migration discovery/application holds a session advisory lock on one dedicated Postgres connection. An unreleased lock destroys that pool connection. This concurrency mechanism has fake-client tests; deployment against real Redis/Postgres still needs integration verification.

## Build and architecture checks

Edit source `.ts`/`.tsx`; `.js`, `.d.ts` and `.js.map` in `dist` are generated. Backend `.js` import specifiers are intentional Node ESM paths. Tests/fixtures live outside source. Type checking emits nothing; build writes app/package `dist` directories and caches in `node_modules/.cache/aou`. Editor settings hide generated output. The clean command verifies known targets are inside the workspace, not links or tracked files, before removal.

`npm run check` runs structural rules, type checking, lint and tests. Structure rules reject generated/test files in source, source imports of tests, router imports of data/AI infrastructure, services importing HTTP transport, and forbidden frontend layer/private-feature imports. `npm run build` additionally verifies deployable Node ESM and browser output. Tests resolve the shared package to source to avoid stale generated contracts.

## Limits

- Usage remains readable by any signed-in user under the existing single-tenant MVP policy; multi-tenant usage scoping needs a separate data-model change.
- Storage SQL/memory implementations are shared adapters. Module repositories limit capabilities; they are not separate databases.
- The app does not train/load model weights, automatically calibrate personas or collect human surveys. See the [pilot](evaluation/HUMAN-PILOT.md).

- The publish sweep claims each post in the statement that selects it (`publish_claimed_at`, five-minute expiry), so several API processes can run it without double-publishing; a claim from a dead process is picked up after it expires.
- Auth rate limits are fixed-window counters in the `rate_limit_counters` table, incremented in one upsert, so restarts and extra API instances keep the same count. A failed counter read fails open (logged), never closed.
- The web app is a single page whose address bar is the source of truth for the current screen (`app/router.ts`): page, business and post live in the path, so refresh, back/forward and pasted links behave. Page components stay unaware of it; the workspace model maps the route to state.
- LLM usage is attributed to the business that caused the call: the entry points wrap the model work in `withBusiness`, the provider's usage hook reads it back, and `listUsage` joins through the owner's businesses, so the totals are per tenant rather than per database.
- Connected channels live in `meta_connections` (page id and name, the Instagram account attached to the page, an encrypted page token, and the business it is linked to). The OAuth `state` carries the user id and is signed and time-limited; publishing resolves the business's own connection first and only then falls back to the environment adapter, so one deployment can serve several businesses with different pages.
- Accounts carry an optional `users.email_verified_at`. One-time links live in `auth_tokens` (kind `reset` or `verify`, only a SHA-256 hash of the token, an expiry and a `used_at`); redeeming one is a single conditional UPDATE, so the same link cannot be used twice concurrently. Mail goes through `lib/mailer.ts`: SMTP when configured, the log otherwise.
- Public image links are bearer URLs: anyone holding one can fetch that approved image until the post changes. They are signed per image and only cover approved images.
- Automated coverage uses scripted models, fake provider responses and PGlite. Live provider quality, Redis lifecycle, advisory-lock behavior under real concurrent connections and pgvector require deployment verification.
