# mysm redesign: local review

Implemented and reviewed locally on 7 December 2026. The subsequent branch/commit/push was requested separately by the owner; no application deployment was performed. The existing backend structured-output/post-policy refactor and the supplied HTML reference were preserved. The implementation plan and repository audit are in [REDESIGN-PLAN.md](REDESIGN-PLAN.md).

## Audit findings and implementation

| Earlier issue | Implemented behavior |
| --- | --- |
| Generation details were hidden behind post cards | A focused brief opens the actual returned post ID in the live workspace |
| Progress lacked inspectable intermediate outputs | An 18-checkpoint timeline displays saved graph results, research, sources, personas and drafts |
| Persona feedback was dense and difficult to compare | An audience matrix, individual reviewer opinions, expandable persona context, evidence and cultural audits |
| A final caption could be confused with an evaluated draft | Three rounds explicitly evaluate V0/V1/V2; final V3 has no fourth evaluation |
| Navigation and in-progress work were easy to lose | Account-scoped business/page/post recovery, owner/business-scoped unfinished briefs, real activity queue |
| Layout and typography differed substantially between languages | Self-hosted fonts, natural Arabic text, RTL shell, logical spacing and isolated numeric/technical values |
| Decorative controls suggested unavailable functionality | Real dashboard counts, actual assets and metrics, explicit empty states, no fake notifications/charts/social connections |
| Delayed requests could replace a newer business or post | Identity-checked snapshots, cancellation, serial polling, backoff, timeout and stale-response regression tests |

## Design system and screens

Charcoal `#242820`, ivory `#F7F6F1`, vermilion `#E95129`, lime `#E2EDB1` and forest `#265D48`. Action buttons use a darker vermilion for readable white text. Inter handles English interface text, Fraunces adds editorial headings, and IBM Plex Sans Arabic handles Arabic. Fonts ship locally. The brand composition is original typography/CSS, not a data visualization or generated marketing image.

The redesign covers authentication, dashboard, business intake/interview/profile/knowledge graph, strategy creation, month/week/list calendar, content brief and queue, generation workspace, audience lab, research, version comparison, generation history, final review, media, analytics and settings. Existing feature clients and shared contracts remain the boundaries between UI and backend.

The final review retains editing, approval, rejection, regeneration, retry, image generation/approval/rejection, ZIP export, publishing and recorded metrics. Manual edits are distinguished from saved evaluated versions. Publishing and approval are separate decisions. Saved publishing time is an optional preference; an automatic publishing scheduler is not implemented.

## Live behavior and integrity

- Polls read the selected post and its generation attempts together about every two seconds. Slow requests do not overlap subsequent polls. A failed companion request is aborted; stalled reads time out after 20 seconds. Temporary errors keep saved results visible and back off up to 30 seconds. Ownership/authentication failures stop automatic retries.
- Post/business/account changes cancel obsolete reads. Cross-business responses cannot populate the workspace. Logout clears scoped navigation and unmounts the active workspace. Background workspace refresh failures preserve the loaded page.
- Completion requires a second terminal snapshot. Individual persisted persona verdicts appear independently. Pending reviewers have no fabricated opinions or scores; incomplete evaluations never imply approval or cultural clearance.
- `run.next` identifies the next checkpointed operation. Labels say “awaiting results”; there are no fake execution timers, percentages, token streams or model reasoning traces.
- Follow-latest can be disabled. Selected rounds, attempts and comparison versions remain stable during polling and language changes. Completion offers final review without forcing a pinned inspection to move. Refresh restores the selected business/page/post; inspection tabs/follow mode return to their defaults.
- Interface language changes UI text and direction. Existing business/model/source content remains in its original language. The established business output-language mechanism continues to control new generated content.

## Screenshot and responsive review

The final browser run captured **247 screenshots**, including live saved-checkpoint states, using Microsoft Edge through its DevTools protocol. Both languages were checked at **360, 390, 768, 1024, 1440 and 1920 pixels**. The run found **zero browser runtime exceptions**, no document-width overflow and no untranslated literal interface keys in the checked screens. Tabs, timeline strips and evaluation matrices may scroll within their own containers on small screens.

Captures and machine-readable measurements are local ignored artifacts under [build/redesign](../build/redesign/). The exact list and observed live checkpoints are in [browser-report.json](../build/redesign/browser-report.json). Artifacts are not included in Git. The prior review captured 248 frames; frame counts vary because saved checkpoints can be observed between different polling intervals.

Representative screenshots were opened and visually inspected, not merely generated:

| Area / language | Capture | Visual observation |
| --- | --- | --- |
| Dashboard / English | [1440px](../build/redesign/screenshots/en-dashboard-1440.png) | Editorial hero, actual counts, readable queue and clear next actions |
| Audience lab / Arabic | [1440px](../build/redesign/screenshots/ar-audience-lab-1440.png), [390px](../build/redesign/screenshots/ar-audience-lab-390.png) | Right-side navigation/timeline on desktop; stacked panels and contained tabs on mobile |
| Round one / English | [1024px](../build/redesign/screenshots/en-round-1-1024.png) | Evaluated V0 identified; scores and recorded reviewer count stay distinct |
| Final review / Arabic | [390px](../build/redesign/screenshots/ar-human-review-390.png) | Readable approval form and explicit V3/round-three distinction |
| Research / Arabic | [1440px](../build/redesign/screenshots/ar-research-evidence-1440.png) | Saved analysis and evidence availability presented without invented sources |
| Version comparison / English | [768px](../build/redesign/screenshots/en-version-comparison-768.png) | Version selectors remain visible; comparison stacks for available space |
| Generation history / Arabic | [390px](../build/redesign/screenshots/ar-generation-history-390.png) | Long labels scroll inside the component rather than widening the document |
| Content brief / English | [390px](../build/redesign/screenshots/en-studio-390.png) | One primary action, platform and optional time, visible source entry section |
| Business / Arabic | [1440px](../build/redesign/screenshots/ar-business-1440.png) | Readable profile facts, guided discovery and existing knowledge graph |
| Calendar / Arabic | [768px](../build/redesign/screenshots/ar-plan-768.png) | RTL day order and topic labels fit the tablet month view |
| Media / English | [1920px](../build/redesign/screenshots/en-media-1920.png) | Actual fixture asset, image prompt and approval state; no fake gallery |
| Authentication | [Arabic 360px](../build/redesign/screenshots/ar-login-360.png), [English 360px](../build/redesign/screenshots/en-registration-360.png) | Stacked hero/forms, readable labels and visible password toggle |
| Settings / Arabic | [390px](../build/redesign/screenshots/ar-settings-390.png) | Separate account/interface/content-language sections; readable email |
| Analytics / English | [1440px](../build/redesign/screenshots/en-analytics-1440.png) | Zero-data states stay empty and distinguish recorded metrics from simulation |

Numeric scores and color codes were additionally isolated for mixed-direction display after visual review. Keyboard tests cover RTL/LTR arrow navigation, disabled-tab skipping, Home/End, focus and tab/panel association. Reduced-motion preferences and visible focus are supported. This is not a formal WCAG or assistive-device certification.

## Verification

`npm run check` verifies structure, types, ESLint and the complete automated suite, including the real local API end-to-end flow. `npm run build` builds the server/shared packages and production frontend. **Final result: all checks passed, 184 tests in 35 files passed, and the production build succeeded.** Frontend output is approximately 362.38 kB JavaScript (108.98 kB gzip) and 65.76 kB CSS (17.79 kB gzip), plus self-hosted fonts. Git whitespace validation also passed.

Coverage includes partial verdicts, incomplete reviews/audits, exact version mapping, pinned rounds across updates and locale changes, correct returned IDs, calendar requests, multiple jobs, refresh recovery, account/business isolation, authentication failure, retry, stale responses, backoff, request timeout/cancellation, manual edits and keyboard navigation. The end-to-end test retains register → business → interview → strategy → calendar → post → regeneration/history → image approval → post approval → manual publish → metrics → analytics. Existing API tests additionally cover rejection/export, evidence failures and retry/ownership rules.

The browser exercise uses real HTTP routes, the real graph/checkpoint handler and isolated memory storage, with a scripted bilingual model and deliberate delays. It observed individual partial reviews in all three rounds and the final four saved versions. No live LLM, Tavily, Redis, external publishing or live database deployment was verified. Postgres behavior remains covered by the existing PGlite/fake-client tests.

## Backend scope and remaining limits

No new production generation endpoint, progress schema, prompt methodology or database migration was needed for this redesign. The browser uses existing owned post and generation-history endpoints. Only the isolated demo entry point gains bilingual delayed fixtures and original SVG assets. Pre-existing structured-output/post-policy changes are separate work already present in the tree.

Real-world audience accuracy, cultural fairness and commercial effectiveness are not established by simulated reviewers. Search provenance is displayed but sources are not independently validated. Manual metrics are not platform analytics synchronization. Real publishing still needs configured adapters; the Instagram public-media/container limitation remains. Usage aggregation retains the existing MVP tenant policy. Demo records reset on process restart, and scripted assets/replies are not production provider results.

## Reproduce the local browser review

Run an isolated demo API and Vite server in separate PowerShell terminals (use ports different from your normal development services):

```powershell
$env:PORT = '3027'
$env:DEMO_STAGE_DELAY_MS = '1100'
npm.cmd run demo:api
```

```powershell
$env:API_URL = 'http://127.0.0.1:3027'
npm.cmd run dev -w @aou/web -- --host 127.0.0.1 --port 5187 --strictPort
```

Start an isolated Edge profile with DevTools enabled, then run the checked-in review driver:

```powershell
$reviewProfile = Join-Path $env:TEMP 'mysm-redesign-review'
Start-Process -FilePath 'C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe' -WindowStyle Hidden -ArgumentList @('--headless=new', '--remote-debugging-port=9247', ('--user-data-dir="' + $reviewProfile + '"'), 'about:blank')
node scripts/browser-review.mjs
```

The script is restricted to localhost URLs, creates isolated example accounts and records, and writes screenshots/report under `build/redesign`. It never uses your production credentials or commits artifacts. Node 22+ is required. The API and web URLs can be overridden with `REVIEW_API_URL` and `REVIEW_WEB_URL`; the browser port is 9247.

## Working-tree file inventory

The complete inventory below includes this redesign, the preserved earlier backend refactor, and the supplied HTML reference. Existing backend changes cover JSON parsing/structured output, post-state policy, consuming services, storage adapters and their tests; they were not introduced as a new progress API. `docs/ARCHITECTURE.md` describes both sets of work. No environment/credential file is included.

```text
apps/api/src/demo.ts
apps/api/src/lib/parse-json.ts
apps/api/src/modules/business/ai/interview.ts
apps/api/src/modules/media/media.service.ts
apps/api/src/modules/planning/ai/generate.ts
apps/api/src/modules/posts/ai/generation/graph.ts
apps/api/src/modules/posts/ai/handler.ts
apps/api/src/modules/posts/posts.service.ts
apps/api/src/modules/publishing/publishing.service.ts
apps/api/src/storage/memory-store.ts
apps/api/src/storage/postgres/pg-store.ts
apps/web/e2e/flow.test.tsx
apps/web/package.json
apps/web/src/app/App.tsx
apps/web/src/app/AppShell.tsx
apps/web/src/app/WorkspaceRouter.tsx
apps/web/src/app/model/use-business-data.ts
apps/web/src/app/model/use-workspace.ts
apps/web/src/features/analytics/Analytics.tsx
apps/web/src/features/auth/Auth.tsx
apps/web/src/features/business/Business.tsx
apps/web/src/features/business/BusinessList.tsx
apps/web/src/features/business/GraphView.tsx
apps/web/src/features/business/InterviewStep.tsx
apps/web/src/features/dashboard/Dashboard.tsx
apps/web/src/features/media/ImageCard.tsx
apps/web/src/features/media/Media.tsx
apps/web/src/features/media/media.api.ts
apps/web/src/features/planning/Creating.tsx
apps/web/src/features/planning/Plan.tsx
apps/web/src/features/posts/GenerationHistory.tsx
apps/web/src/features/posts/PostChat.tsx
apps/web/src/features/posts/Review.tsx
apps/web/src/features/posts/Studio.tsx
apps/web/src/features/posts/posts.api.ts
apps/web/src/features/settings/Settings.tsx
apps/web/src/main.tsx
apps/web/src/shared/api/http.ts
apps/web/src/shared/i18n/messages.ts
apps/web/src/shared/styles/i18n.css
apps/web/src/shared/styles/index.css
apps/web/src/shared/ui/index.tsx
apps/web/tests/interface.test.tsx
apps/web/tests/translations.test.ts
apps/web/tests/workspace.test.tsx
docs/ARCHITECTURE.md
docs/RUNNING.md
package-lock.json
packages/shared/src/index.ts
packages/shared/src/posts.ts
apps/api/src/demo/fixture-model.ts
apps/api/src/providers/structured-output.ts
apps/api/tests/providers/structured-consumers.test.ts
apps/api/tests/providers/structured-output.test.ts
apps/web/src/app/model/workspace-location.ts
apps/web/src/features/posts/generation/AudienceLab.tsx
apps/web/src/features/posts/generation/AuditPanel.tsx
apps/web/src/features/posts/generation/DraftComparison.tsx
apps/web/src/features/posts/generation/GenerationWorkspace.tsx
apps/web/src/features/posts/generation/PostPreview.tsx
apps/web/src/features/posts/generation/ResearchPanel.tsx
apps/web/src/features/posts/generation/WorkflowTimeline.tsx
apps/web/src/features/posts/generation/model.ts
apps/web/src/features/posts/generation/use-post-generation.ts
apps/web/src/shared/i18n/studio-messages.ts
apps/web/src/shared/styles/library.css
apps/web/src/shared/styles/studio.css
apps/web/src/shared/ui/Brand.tsx
apps/web/src/shared/ui/PostStatus.tsx
apps/web/src/shared/ui/Tabs.tsx
apps/web/tests/studio/fixtures.ts
apps/web/tests/studio/live-model.test.ts
apps/web/tests/studio/live-polling.test.tsx
apps/web/tests/studio/live-workspace.test.tsx
apps/web/tests/studio/tabs.test.tsx
docs/REDESIGN-PLAN.md
docs/REDESIGN-REVIEW.md
mysm-studio-v3-bilingual.html
packages/shared/src/post-policy.ts
packages/shared/tests/post-policy.test.ts
scripts/browser-review.mjs
```
