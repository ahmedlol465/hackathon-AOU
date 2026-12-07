# mysm Creative Intelligence Studio — implementation plan

## Phase 1: repository audit

Baseline: React 18/Vite/TypeScript, feature-based frontend, authenticated feature API clients, Zod shared contracts, modular Express/LangGraph backend. The working tree already contains the backend structured-output/post-policy refactor; preserve it. The untracked `mysm-studio-v3-bilingual.html` is a visual reference, never production data.

Reviewed README, CODEMAP, ARCHITECTURE, RUNNING, the prototype, frontend screens/state/styles/localization/tests and generation contracts/graph/storage. Current UI hides generation details until review, uses a sequential chat composer, loses selected-post navigation on refresh, and shows decorative/unsupported dashboard controls. Existing colors, English/Arabic font parity, dense persona feedback and fragmented image loading need replacement.

Confirmed backend order: context → evidence → market → culture → creative → audience → persona audit → draft 0 → review/audit/revision × 3 → done. Individual reviewer verdicts persist before each round finishes. `GenerationRun.next` names the next checkpointed operation, not proof a provider is currently executing. The 0→1→2→3 draft mapping must remain explicit; final version 3 has no audience scores of its own.

No backend progress-schema additions are necessary. Use owned `GET /posts/:id` and `/generations`; serial polling with cancellation/backoff and final snapshot retrieval. Preserve all AI prompts, scores, evidence configuration, checkpoints, ownership checks and retry/regeneration semantics. Demo-only delays/localized replies will make checkpoints inspectable without inventing production progress.

## Phases 2–3: foundation and shell

Charcoal/ivory/vermilion/lime/forest tokens; Inter, editorial Fraunces and self-hosted Arabic typography. Original typographic identity, compact navigation, real generation activity, accessible shared tabs/status/empty states. Replace decorative auth/dashboard charts with editorial composition and actual records/next steps. All new static text enters the existing locale catalog; logical CSS and mixed-direction isolation throughout.

## Phases 4–5: flagship workspace

Focused brief, canonical platform values, optional schedule/evidence, calendar-origin requests and returned-ID navigation. Persist business/account-scoped navigation and unfinished brief values. A selected-post polling hook owns snapshots, connectivity and cleanup. Pure checkpoint selectors drive an 18-stage timeline, research/evidence, progressively revealed personas, pending/complete/incomplete reviewers, evaluation matrix, audits and word-level version comparisons. Follow-latest is optional; pinned rounds/attempts survive new snapshots. Completion offers human review without interrupting pinned inspection. Existing edit/approval/rejection/regeneration/images/export remain available.

## Phase 6: remaining screens

Guided business discovery and readable brand dossier, strategy review and visual calendar, real asset library, metrics distinct from simulated scores, organized account/workspace/language settings. Existing functionality remains wired to feature clients.

## Phase 7: verification and deliverables

Deterministic delayed snapshots test partial reviews, all versions, incomplete audits/reviews, retries, navigation/refresh, pinned selection, stale/cross-business responses, backoff and terminal snapshots. Run all checks/build/end-to-end tests. Inspect actual browser screenshots for Arabic and English at 360/390/768/1024/1440/1920 widths; record observations, screenshots, changed files and limitations in `REDESIGN-REVIEW.md`. Demo/service claims remain separate. No commit, push or deployment.
