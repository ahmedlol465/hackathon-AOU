# Phase 0: Audit

## This repo
Empty at start (README + .gitignore only). Greenfield.

## Existing related work by the same owner (read-only review, nothing copied)
- `ahmedlol465/Ai_marketing_OS` (private, Nov 2026): pnpm + Turborepo, Next.js 15, Prisma, NextAuth, BullMQ worker, multi-provider AI router.
- `ahmedlol465/hackathon-ai-marketing` (private, Nov 2026): same family, 5 workspaces, 100 DB tables, wide scope (video, 4 social platforms), self-described as partial and not production-ready.

Both are Next.js + Prisma, not the requested React + Node + LangGraph stack, and both are very broad. This repo does not reuse them. Ideas worth carrying over later: BullMQ worker split, human approval before publishing, Zod-validated domain types.

## Environment
Node 22, npm 10, local PostgreSQL client 14. No Docker in the build sandbox, so tests must not require Postgres/Redis for phase 1 (unit tests with in-memory fakes; DB integration tests come once a database is available).

## Decisions (defaults, change on request)
| Topic | Default | Why |
|---|---|---|
| Layout | npm workspaces monorepo: `apps/api`, `apps/web`, `packages/shared` | Fewer tools than Turborepo; works everywhere |
| API | Node + Express + Zod validation | Simple, well known, matches "React, Node.js" |
| Web | React + Vite + TypeScript | Plain React SPA, cheap to host |
| DB | PostgreSQL + pgvector, SQL migrations with Drizzle | Light, typed, no code generation step |
| Queue | BullMQ on Redis | As requested |
| Agents | LangGraph.js graphs, LangChain.js model wrappers behind one `LLMProvider` interface | Swap models per task to control cost |
| Cost control | Cheap model default, per-business token budget, cache by prompt hash | Needed to charge customers |
| Billing | Not in early phases; data model carries `workspace_id` everywhere so plans can attach later | Avoid rework |

## Phases
1. Foundation: monorepo, TS strict, lint, tests, config, health endpoint, auth (register/login), business registration. 
2. AI interview (LangGraph) producing a brand/business profile.
3. Strategy generation and approvable marketing calendar.
4. Chat-requested post, research and writer agents via BullMQ.
5. Brand-aware image generation, review and approve flow.
6. Publishing and performance learning.
