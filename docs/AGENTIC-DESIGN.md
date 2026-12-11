# Adaptive brand research and audience simulation

Implementation brief from the supervisor's feedback. Prompt policy: `adaptive-brand-v1`, in `modules/intelligence/prompts.ts`.

## Delivery contract

1. Before creating a strategy, plan business-specific research, collect permitted search excerpts, analyse market/cultural context/competitors, and run a separate citation critic. Save the source IDs, uncertainty and action reasons with the strategy. Calendar creation consumes that report. Missing search or failed analysis produces a clearly provisional report, never fabricated verification.
2. Generate a panel of exactly 100 distinct, identified behavioral personas using compact archetypes and individual decision contexts. Each is explicitly a simulation. Evaluate every persona in bounded batches against the same draft; persist individual verdicts and incomplete batches. Do not treat simulated agreement as market validation.
3. Let review results decide whether to accept, revise or request human review. Bound work by three review rounds, checkpoint every batch, resume completed work without repeating it, and disclose failures. No claim of human consciousness, real customer testimony or independent empirical validation.
4. Replace the fixed interview question order with structured decisions based on all previous answers. Permit completion after three useful answers, cap at ten, detect repeated questions, and retain a truthful guided fallback without assigning answers to incorrect fields.
5. Add optional, explicit microphone dictation using the browser's speech service. Review/edit the transcript before sending it as an answer. Abort recognition and stop timers on navigation, cap dictation at 60 seconds/2,000 characters, and never persist raw audio or submit an answer automatically. Explain browser-provider processing before recording. Unsupported browsers retain typed input; no new audio-upload API or provider key is introduced.
6. Keep the existing modular architecture, approval workflow, Arabic/English interface and source provenance. Add tests for research failure/citation integrity, all 100 reviewers, adaptive stopping, interview continuation and voice input. No new microservice is needed.

## Commit sequence

- First commit: this brief and versioned prompts.
- Research report and pre-strategy integration, tests.
- Adaptive interview and optional voice, tests.
- 100-person panel, bounded adaptive review, visible simulation diagnostics, tests.
- Final regression checks and local commits. Do not push.

## Important interpretation

An agent can act like a thoughtful colleague by choosing actions from observed state, using tools, remembering fixed persona goals, questioning weak evidence and explaining its next action. It cannot become a human or turn synthetic opinions into actual customer evidence. Unknown facts must stay unknown. Search is limited to the configured allowed domains; competitor coverage can therefore remain incomplete.

## Implemented architecture

The existing service/repository/router architecture remains. No dependency or microservice was added. Durable post runs still use the existing generation leases and JSON checkpoints; research is stored in the existing strategy JSON, so no database migration is required.

| Area | Implementation |
| --- | --- |
| Prompt policy | `apps/api/src/modules/intelligence/prompts.ts` |
| Pre-strategy research | `modules/intelligence/research.ts`, called by the planning service |
| Research schema | `packages/shared/src/intelligence.ts`, optional `Strategy.research` |
| Research visibility | `features/planning/ResearchReport.tsx` |
| Adaptive interview | `modules/business/ai/interview.ts`, existing interview API |
| Optional voice | `features/business/VoiceAnswer.tsx`, browser speech recognition |
| 100-person scenario panel | `modules/posts/ai/generation/panel.ts` |
| Adaptive review/checkpoints | Existing `generation/graph.ts` and `ai/handler.ts` |
| Audience inspection | `AudienceLab.tsx`, ten people per page with all-person totals |

### Research and verification

The research lead proposes up to three targeted queries with purpose and reason. The existing Tavily collector searches only configured allowed domains, deduplicates sources and preserves retrieval/publication metadata. Search queries strip email/phone-like strings. The analyst separates market opportunities, local cultural guidance, competitor observations, claims and missing information. A separate critic sees the full analysis and actual excerpts, checks each claim's citations, considers contradictions/dates and flags omitted unsupported assertions. Unknown or invented source IDs cannot retain a supported status.

Competitor findings are included in the critic's claim list. Source-supported means supported by the supplied excerpt, **not** an independent truth certificate. A critic failure downgrades all claims to unknown. Missing search or analysis yields a provisional report carrying owner facts, unresolved gaps and no invented external research. Strategy generation receives the report; calendar generation receives it too. Legacy approved strategies acquire a report before their next generated calendar. Manual strategy edits retain the server's research provenance rather than trusting replacement citations from the browser.

Generation reuses the research sources and uncertainty. Raw source excerpts remain separate from owner notes, and instructions embedded in either are not treated as agent instructions.

### Interview and voice

The normal model path returns a structured decision `{done, question, reason}` based on all known facts and prior answers. It can finish after three answers and cannot exceed ten. Plain-question output from older providers remains compatible with the previous six-answer profile boundary. Exact repeated questions trigger a guided alternative; guided questions already asked out of order are skipped. If a provider fails, the saved session continues in guided mode instead of hammering that provider on every answer. Fallback profile fields use only answers paired to known questions; other answers remain in the summary instead of being assigned to arbitrary competitor/tone fields.

Voice requires an explicit click and browser microphone permission. The transcript goes into the editable answer field, never directly into the interview API. Dictation is limited to 60 seconds and 2,000 characters. The app aborts recognition and clears callbacks/timers on navigation or while an answer is being submitted. Raw audio is not persisted by this app. The interface explains that the browser's recognition provider may process audio online. Unsupported browsers or denied permission retain typed input. See [MDN SpeechRecognition](https://developer.mozilla.org/en-US/docs/Web/API/SpeechRecognition) for browser/service limitations.

### Audience model and decision policy

The strategist proposes five to ten brand-specific behavioral archetypes; one to ten are accepted for smaller-model compatibility. The application expands them into exactly 100 stable individuals with distinct IDs, buying situations and decision styles. Goals, barriers, citations and disclosed assumptions remain fixed across rounds. Equal scenario coverage is a design choice, not an estimate of population composition. The 100 members are therefore a **scenario panel**, not 100 separately observed customers or statistically independent respondents.

Every member receives an individual verdict on the same frozen draft. Ten reviewers are requested per model call, with strict name/cardinality checks and scores from one to five. A bad batch produces incomplete reviews with `approve: null`; it cannot invent approvals. Checkpoints persist after each batch. Resumption skips already saved members. Two consecutive failed batches stop further review calls and mark remaining members unavailable. If no complete review is available, the controller immediately hands the saved draft to the owner instead of repeating outage requests.

After each round, a cultural/consistency critic and diagnostics feed a bounded controller:

- Accept the existing evaluated draft when all 100 reviews are complete, at least 80 approve, mean trust is at least 3.5/5, audit/consistency checks pass, and near-duplicate wording is below the policy threshold.
- Otherwise revise using the actual objections and evaluate again with the same panel.
- After at most three rounds, retain the last **evaluated** draft and require owner review. Do not create an unreviewed final revision just to reach a fixed V3.

These thresholds are disclosed application policy, not scientifically calibrated conversion predictors. The controller records the action/reason. Incomplete research, unavailable or high-severity cultural checks, or a human-review decision prevent automatic approval by the existing auto-publish switch. Manual owner approval remains available. Legacy generation snapshots without adaptive metadata keep their old display semantics.

### Cost and operational bounds

A successful first-round post uses ten review calls plus research/writing/audit calls. Up to three rounds can require thirty review calls; structured-output repair and provider transport retries are additional. Model/provider quotas still apply. The app records incomplete work and retains owner review rather than inventing responses. Research is synchronous with the existing strategy request; post generation remains a background durable job. There is no new external analytics ingestion, causal market validation or automated competitor scraping beyond the permitted search excerpts.

## Validation

Tests cover claim citation integrity, missing providers, research before planning, adaptive interview completion/capping, non-repeating guided questions, truthful fallback profiles, explicit voice consent/transcripts/cleanup, all 100 members, fixed drafts and identities, batched JSON repair, incomplete reviews, early stopping, repetitive-feedback diagnostics, bounded revisions, checkpoint resumption, and manual review despite an auto-publish setting. Existing API ownership, store, frontend and full-product-journey tests remain enabled.

An isolated Edge review captured 32 screens: research, the audience panel, the next page of people and voice input, in Arabic/English at 360/390/768/1440px. No horizontal document overflow or browser runtime exceptions occurred. The visual review used fixtures and changed no live business records. Real microphone quality and recognition availability still depend on the user's device, browser and speech service; tests exercise its lifecycle through a controlled recognizer.

Final verification: `npm run check` passed structure checks, TypeScript, ESLint and **416 tests in 72 files**, including the full product journey against the real application API with controlled providers. `npm run build` passed the shared/API build and production web bundle. `git diff --check` passed. All changes are committed locally on `feat/adaptive-brand-agents`; no push is requested or performed. Live 100-person generation was not load-tested against a paid/provider account, and real microphone quality was not measured.
