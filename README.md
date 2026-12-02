# hackathon-AOU: mysm - Manage your social media

A business owner registers, completes an AI interview, gets a brand profile and marketing strategy, approves a calendar, requests posts by chat, and reviews AI-made content and brand-aware images.

Stack: React, Node.js, TypeScript, LangChain.js, LangGraph.js, PostgreSQL + pgvector, Redis, BullMQ.

Status: phase 1 complete. See `docs/`.

## Status
Phase 22 done: persona sub-agents - 1-3 audience personas derived per post review the combined draft one by one; the creative regenerates after each objection. The user sees the combined post first, then the updated one, with each persona's note and a first-draft compare on the post card.
Phase 6 done: React web app covering the whole flow (`apps/web`).
Phase 11 done: learning loop (post metrics + insights + performance/similarity feedback into generation).
Phase 10 done: publishing (manual by default, Meta Facebook adapter behind env, Instagram flagged).
Phase 9 done: embedding provider + content_embeddings storage + similarity search (JS cosine, pgvector path flagged).
Phase 8 done: LLM client hardening (timeouts, retries) + per-call usage logging (GET /usage).
Phase 7 done: image bytes can live outside the DB (IMAGE_STORAGE_DIR) and posts export as a publish-ready zip.
Phase 5b done: Cloudflare Workers AI (FLUX.1 schnell) image adapter.
Phase 5 done: brand-aware image generation (provider interface + mock) and image approval.
Phase 4 done: chat-requested posts through a queued research + writer agent pipeline.
Phase 3 done: strategy generation and approvable marketing calendar.
Phase 2 done: Postgres store, AI interview (LangGraph.js), docker-compose. See `docs/RUNNING.md` for setup and what is verified.

## Phase 1 (done): foundation
npm workspaces: `packages/shared` (Zod schemas), `apps/api` (Express: `/health`, `/auth/register`, `/auth/login`, `/businesses`).
Storage sits behind a `Store` interface; phase 1 uses an in-memory store, Postgres comes next.

    npm install
    cp .env.example .env   # set JWT_SECRET
    npm test && npm run typecheck && npm run lint
    JWT_SECRET=... npm run dev:api

Next: pick an image provider and wire it, then the React web app and publishing.
