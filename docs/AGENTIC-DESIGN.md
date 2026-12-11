# Adaptive brand research and audience simulation

Implementation brief from the supervisor's feedback. Prompt policy: `adaptive-brand-v1`, in `modules/intelligence/prompts.ts`.

## Delivery contract

1. Before creating a strategy, plan business-specific research, collect permitted search excerpts, analyse market/cultural context/competitors, and run a separate citation critic. Save the source IDs, uncertainty and action reasons with the strategy. Calendar creation consumes that report. Missing search or failed analysis produces a clearly provisional report, never fabricated verification.
2. Generate a panel of exactly 100 distinct, identified behavioral personas using compact archetypes and individual decision contexts. Each is explicitly a simulation. Evaluate every persona in bounded batches against the same draft; persist individual verdicts and incomplete batches. Do not treat simulated agreement as market validation.
3. Let review results decide whether to accept, revise or request human review. Bound work by three review rounds, checkpoint every batch, resume completed work without repeating it, and disclose failures. No claim of human consciousness, real customer testimony or independent empirical validation.
4. Replace the fixed interview question order with structured decisions based on all previous answers. Permit completion after three useful answers, cap at ten, detect repeated questions, and retain a truthful guided fallback without assigning answers to incorrect fields.
5. Add optional, explicit microphone recording and transcription. Review/edit the transcript before sending it as an answer. Stop tracks/timers on cancel or navigation, limit size/duration, validate access and media input on the API, and never persist raw audio or submit an answer automatically. Explain provider processing before recording.
6. Keep the existing modular architecture, approval workflow, Arabic/English interface and source provenance. Add tests for research failure/citation integrity, all 100 reviewers, adaptive stopping, interview continuation and voice input. No new microservice is needed.

## Commit sequence

- First commit: this brief and versioned prompts.
- Research report and pre-strategy integration, tests.
- Adaptive interview and optional voice, tests.
- 100-person panel, bounded adaptive review, visible simulation diagnostics, tests.
- Final regression checks and local commits. Do not push.

## Important interpretation

An agent can act like a thoughtful colleague by choosing actions from observed state, using tools, remembering fixed persona goals, questioning weak evidence and explaining its next action. It cannot become a human or turn synthetic opinions into actual customer evidence. Unknown facts must stay unknown. Search is limited to the configured allowed domains; competitor coverage can therefore remain incomplete.
