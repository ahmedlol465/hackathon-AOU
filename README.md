# hackathon-AOU: AI Marketing OS

A business owner registers, completes an AI interview, gets a brand profile and marketing strategy, approves a calendar, requests posts by chat, and reviews AI-made content and brand-aware images.

Stack: React, Node.js, TypeScript, LangChain.js, LangGraph.js, PostgreSQL + pgvector, Redis, BullMQ.

Status: phase 1 complete. See `docs/`.

## Phase 1 (done): foundation
npm workspaces: `packages/shared` (Zod schemas), `apps/api` (Express: `/health`, `/auth/register`, `/auth/login`, `/businesses`).
Storage sits behind a `Store` interface; phase 1 uses an in-memory store, Postgres comes next.

    npm install
    cp .env.example .env   # set JWT_SECRET
    npm test && npm run typecheck && npm run lint
    JWT_SECRET=... npm run dev:api

Next: phase 2, Postgres store (Drizzle + pgvector) and the AI interview (LangGraph.js).
