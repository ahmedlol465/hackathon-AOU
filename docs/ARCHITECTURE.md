# Architecture

A short map of how mysm is put together, and where to change things.

## Layout

    packages/shared/       Zod schemas and types used by both sides (the contract)
    apps/api/src/
      main.ts              Entry point: reads env, builds the real parts, starts the server
      app.ts               Composition root of the HTTP layer (30 lines): mounts routes
      http/
        context.ts         AppContext: the interfaces the HTTP layer depends on
        helpers.ts         Auth, ownership checks, error mapping shared by routes
      routes/              One module per feature: auth, business, planning, posts,
                           media, publishing, learning, usage
      store.ts             Store interface + in-memory implementation (tests, demo)
      db/                  Postgres implementation (pg-store), schema, migrations runner
      llm.ts               LLMProvider interface + OpenAI-compatible adapter
      images.ts, cloudflare-images.ts   ImageProvider interface + Cloudflare adapter
      queue.ts             PostQueue interface + BullMQ adapter + inline test queue
      publishers.ts        Publisher interface + manual and Meta adapters
      embeddings.ts        EmbeddingProvider interface + adapter
      media.ts             ImageBlobs interface (database or disk storage)
      interview/, planning.ts   The LangGraph interview and the strategy/calendar generators
      post-agents.ts           Post pipeline: market, culture (thaqafa), creative, combine, then 1-3 persona reviewers in one LangGraph graph; a persona objection regenerates the draft (posts.first_draft keeps the pre-persona version, posts.persona_notes the verdicts)
      graph/build.ts         Turns the intake form + interview answers into the knowledge graph (deterministic, no LLM)
    apps/api/migrations/   SQL files, applied once each on startup
    apps/web/src/
      App.tsx              Shell: sidebar, top bar, page switch
      api.ts               The only place the web app talks HTTP; maps error codes to messages
      data.ts, hooks.ts    Data loading for the selected business, shared hooks
      screens/             One file (or folder) per sidebar page
      screens/studio/      Studio page split into Studio, PostChat, PostCard, ImageCard, Review, MetricsForm
      screens/GraphView.tsx  Radial SVG picture of the business knowledge graph
      screens/Creating.tsx   "Creating your experience" progress screen after the interview
      screens/plan/          Plan page (Plan, CalendarGrid, Entries): calendar left, strategy right
      screens/Locked.tsx   The "this page is locked, here is the step that unlocks it" card
      ui.tsx, styles.css   Icons, small shared components, design tokens

## How a request flows

Browser -> `api.ts` -> Express route module -> `Store` / `LLMProvider` / `ImageProvider` / `PostQueue` -> response.
Routes validate input with the shared Zod schemas, check the signed-in user owns the business, then call the injected parts. Post generation does not run in the request: the route saves the post, puts its id on the queue, and a worker runs the agents later. The web app polls while a post is working.

## SOLID, with real examples

- **Single responsibility.** `app.ts` only wires. Each file in `routes/` handles one feature. `http/helpers.ts` holds only request concerns. Web screens each own one page.
- **Open/closed.** Adding a social network means writing a new `Publisher` and registering it by channel name in `main.ts`. No route code changes. Same for a new image or LLM provider.
- **Liskov.** The in-memory `Store` and the Postgres store run the same contract test (`store.contract.test.ts`), so either can stand in for the other. The inline queue stands in for BullMQ.
- **Interface segregation.** Providers are small interfaces (`LLMProvider.complete`, `ImageProvider.generate`, `PostQueue.enqueue`, `Publisher.publish`). Code depends on the one it needs, not on a vendor SDK.
- **Dependency inversion.** `createApp(store, config, llm, queue, images, blobs, publishers)` receives interfaces. `main.ts` is the only place that picks real implementations from env vars. Tests pass fakes (a mock LLM, an inline queue, PGlite), so nothing in the suite needs keys or network.

## Where to add things

- New API feature: add `routes/<feature>.ts` exporting `<feature>Routes(app, ctx, http)`, add it to the list in `app.ts`. Add Store methods to the interface in `store.ts`, then to both implementations, and the contract test will tell you if they differ.
- New table or column: add the next numbered SQL file in `apps/api/migrations/`. Never edit an applied one.
- New page: add a file in `apps/web/src/screens/`, a nav entry and a case in `App.tsx`. If it depends on earlier setup steps, render `<Locked need="..." />` first.
- New env option: read it in `main.ts` (or a `*FromEnv` function), document it in `.env.example`.

## Known limits (honest list)

- `store.ts` is one large interface for all features. Splitting it per feature (interface segregation) is the next structural step; it was left alone because both implementations and the contract test depend on it.
- Flat API files (`planning.ts`, `post-agents.ts`, `llm.ts`...) have not been moved into feature folders yet; moving them is pure renaming and would touch most tests.
- Docker, Postgres with pgvector and Redis have not been run against this code (see `docs/DEPLOY.md`).
