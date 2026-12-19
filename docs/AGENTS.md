# What the AI actually does today

An inventory of every agent, prompt and stage that exists in the code on `main`, written for the
decision about an orchestrator: what each one does, what it needs, what it returns, and which
businesses it earns its place for.

Two facts frame everything below.

**There is one model.** Every call goes through one `LLMProvider`
(`apps/api/src/providers/llm.ts`): an OpenAI-compatible `/chat/completions` endpoint, one model id
from `LLM_MODEL`, temperature 0.4, 30s timeout, three retries with 1s/4s/16s backoff. No stage
chooses its own model, and nothing in the code names a model per agent. In the deployed environment
that endpoint is Google's OpenAI-compatible API (Gemini); the code default is an OpenRouter free
model. "Which model it calls" is therefore the same answer for all of them.

**There is no prompt registry.** Every prompt is a string literal at its call site, in the file
named below. Nothing lists the agents in one place, which is why this file exists.

Eleven distinct prompts call the model. Seven of them run inside one post generation; two run
during onboarding; two run in planning.

## A. Onboarding — `apps/api/src/modules/business/`

| # | Code name | Where | Model | Job | Input | Output | Who it is for |
|---|---|---|---|---|---|---|---|
| 1 | Interview questioner (`ask`) | `ai/interview.ts` (`interviewPrompt`, `nextTurn`) | yes | Each turn: choose the weakest of the seven profile fields for this business, then ask one question that fills it, anchored in something the owner said | Business record (name, industry, description, sign-up intake, country, website) + every previous answer | JSON turn `{done, field, anchor, question}`. The anchor is checked against the owner's own words; a question that is not anchored is repaired once, then the scripted question takes that turn. The interview ends when the model says the profile is answerable, with a floor of 2 answers and a cap of 9 | **Universal.** Every business that has no brand profile yet. The number of questions now follows the business: a full sign-up form needs a couple, a one-line description needs more |
| 2 | Brand profile builder (`buildProfile`) | `ai/interview.ts:123` | yes | Turn the interview into the profile every later stage reads | Business + sign-up facts + full transcript | `BrandProfile` JSON: summary, audience, tone[], valueProps[], competitors[], goals[], colors[] (validated by zod) | **Universal.** Nothing downstream works without it |
| 3 | Scripted interview (fallback) | `ai/interview.ts:13-30, 87-111` | no | The same six questions, fixed, in Arabic or English, and a profile assembled from the owner's own words when the model is unavailable | Transcript | Question, or `BrandProfile` | **Universal fallback.** Only runs when the model fails, and it never invents a tone or a competitor |
| 4 | Knowledge graph builder | `knowledge-graph.ts:14` | no | Turn the business and profile into nodes and edges | Business + profile | `BusinessGraph` (products, audience, competitors, goals, tone, values, location) | **Universal.** Deterministic, free, cannot fail |

## B. Planning — `apps/api/src/modules/planning/ai/generate.ts`

| # | Code name | Where | Model | Job | Input | Output | Who it is for |
|---|---|---|---|---|---|---|---|
| 5 | Strategist | `generate.ts:6` | yes | Write positioning, pillars, channels, posting pace and KPIs | Business (name, industry, country, description) + brand profile | `Strategy` JSON; channels are normalized to the canonical ids, unknown ones dropped, fallback instagram+facebook | **Mostly universal, not always useful.** A business that wants one post for one launch gains nothing from six pillars and three KPIs. This is the stage the current product makes everyone pass through first |
| 6 | Calendar planner | `generate.ts:29` | yes | Fill weeks with dated ideas on the strategy's channels and pillars | Business, strategy, start date, number of weeks, recorded results (optional) | Array of `{date, channel, pillar, topic}`, filtered to the strategy's own channels and pillars, max 60 entries | **Conditional.** Earns its place for businesses that post on a rhythm (cafés, clinics, retail). For a one-off announcement it is overhead |

## C. Post generation — `apps/api/src/modules/posts/ai/generation/graph.ts`

A LangGraph state machine. Each node saves a checkpoint, so a failed run resumes where it stopped.
The stage names below are the ones the UI shows in the workflow rail
(`apps/web/src/features/posts/generation/model.ts:18-33`).

| # | Code name | Where | Model | Job | Input | Output | Who it is for |
|---|---|---|---|---|---|---|---|
| 7 | Business context (`context`) | `ai/handler.ts:48-68` | no | Assemble everything the later stages see: brand context, the owner's own words, top past posts with their metrics, similar past posts by embedding | Business, profile, strategy, top posts, embeddings | The `context` string + country, request, channel | **Universal.** Infrastructure rather than an agent |
| 8 | Evidence collection (`evidence`) | `evidence.ts:21` | no (Tavily search) | Pull up to five search excerpts from 1–5 allow-listed domains; never downloads the pages | A query built from the brief (first 300 chars) + country | Evidence cards: url, excerpt, published date, `origin: search_excerpt` | **Conditional.** Only useful when `EVIDENCE_ALLOWED_DOMAINS` holds domains that actually talk about this business's niche. For a new local brand with no indexed coverage it returns nothing, and the run continues as disclosed hypotheses |
| 9 | Market researcher (`market`) | `graph.ts:67` | yes | Analyse audience needs, competitors, hooks and what to avoid | Context, channel, brief, owner feedback, labelled evidence | Free-text markdown, stored as `run.market` and shown under "Market analysis" | **Conditional, and currently the weakest link.** Useful when positioning is genuinely open. For "announce our winter menu" it produces length, because it is asked one general question and answers in prose |
| 10 | Culture advisor (`culture`) | `graph.ts:71` | yes | Say how this business should speak and what to avoid, from the owner's own words | Country, context, brief, market analysis | A few concrete sentences, stored as `run.culture`, shown as "Cultural context" | **Conditional.** Matters for consumer brands in one local market (dialect, Ramadan, local idiom). Little to add for B2B, or for a brand that already writes in its own voice |
| 11 | Copywriter / creative idea (`creative`) | `graph.ts:75` | yes | Write the actual post | Context, brief, channel, owner feedback. Deliberately **not** the market or culture output | `PostContent` JSON: headline, body, hashtags[], imagePrompt | **Universal.** This is the product |
| 12 | Audience strategist (`audience`) | `graph.ts:78` | yes | Define 1–3 behavioural personas | Context, market, culture, evidence | `[{name, segment, goal, objection, evidenceIds[], assumptions[]}]`, validated: unknown evidence ids fail the run, an unsupported persona must disclose assumptions | **Conditional.** Worth it where there are distinct buyer segments (students vs families). For one narrow product it produces interchangeable personas |
| 13 | Cultural auditor, personas (`personaAudit`) | `graph.ts:30, 88` | yes | Check the persona cards for stereotyping, unsupported demographic inference, contradiction with their own goal | Country, culture, personas, evidence | Findings + consistency, stored on the audience snapshot | **Conditional.** Valuable where demographic claims are risky; noise for purely functional content |
| 14 | Combination editor (`combine`) | `graph.ts:89` | yes | Synthesise creative + brand + market + culture into one draft, and on later passes weigh every review | Context, brief, market, culture, creative, persona audit, previous draft, last round's reviews + audit | `{content: PostContent, rationale}` | **Universal.** Runs four times per post: V0, then V1–V3 |
| 15 | Persona reviewer (`review`) | `graph.ts:96` | yes | One persona reviews the frozen draft | Persona, channel, draft, evidence, culture, persona audit | `{approve, opinion, scores{clarity, relevance, trust}}`; a malformed answer is recorded as incomplete, never as approval | **Universal in the current design**, because the three review rounds are the product's method. Runs personas × 3 rounds |
| 16 | Round cultural auditor (`reviewAudit`) | `graph.ts:114` | yes | The same auditor over one round's reviews | Reviews + the draft they reviewed | Findings + consistency; feeds the round diagnostics | **Conditional**, same as 13 |
| 17 | Diagnostics | `diagnostics.ts:7` | no | Measure disagreement on one frozen draft | A round's reviews | Score spread, mean pairwise distance, similar-opinion pairs, consistency rate | **Universal.** Deterministic, free, and the only honest counterweight to "the audience approved" |
| 18 | Observation / next-slot chooser | `modules/posts/observation/observe.ts:82` | no | Read the calendar and the recorded metrics, pick the next open day, topic and evidence | Calendar, recorded results, strategy, now | The next slot + a summary of what was judged | **Conditional.** Only exists when there is an approved calendar |

## D. Called "agents" but not agents

- **Embeddings** (`providers/embeddings.ts`) — similarity lookup for "do not repeat this angle". No chat call.
- **Image generation** (`providers/cloudflare-images.ts`) — Cloudflare Workers AI FLUX. The prompt is the copywriter's `imagePrompt` plus brand colours and tone. Not an LLM agent, and it is the only per-image cost.
- **Publishing** (`providers/publishers.ts`, Meta Graph) and the publish sweep — no model.
- **Learning / insights** (`modules/learning`) — arithmetic over the numbers the owner types in. No model, no predictions.
- **Evaluation CLI** (`modules/evaluation/compare.ts`) — analyses human-pilot ratings offline. No model.
- **`buildGraph`** (knowledge graph) is frequently called an agent in conversation. It is a pure function.
- **`scripts/interview-demo.ts`** runs the real interview against three different businesses and prints the question sequences side by side. It needs `LLM_PROVIDERS_JSON` or the legacy `LLM_API_KEY` settings and costs real calls; it is a harness, not part of the app.

## E. Where the same thing has two names

| In the code | In the UI | In conversation |
|---|---|---|
| `market` node, "You are a marketing researcher" | "Market analysis" (Research & evidence, workflow rail) | "the research agent" |
| `culture` node, "You are a local culture advisor" | "Cultural context" | "the culture agent" |
| `creative` node, "You are a copywriter" | "Creative idea" | "the writer" |
| `audience` node, "You are an audience strategist" | "Audience personas", "Audience Lab" | "the persona agent" |
| `auditAudience` ("You are a cultural auditor") | "Persona cultural audit", "Round N cultural audit", "Cultural review" | "the auditor" |
| `combine` node ("You are a combination editor") | "Initial draft · V0", "Revision · V1–V3", "Version comparison" | "the editor" |
| `review` node ("You are a persona reviewer") | "Audience review 1–3", reviewer cards | "the audience" / "the reviewers" |
| `generateStrategy` / `generateCalendar` | "Your Plan", "Strategy", "Calendar" | "the strategist", "the planner" |

One stale name: tests still script a **"You are a strict marketing editor"** prompt
(`apps/api/tests/http/surface.test.ts`, `apps/web/e2e/flow.test.tsx`). No such prompt exists in
`src` any more. It is a leftover, not an agent.

## F. What one post costs today

With two personas, one generation is **18 model calls**:

- market 1, culture 1, creative 1, audience 1, persona audit 1 = 5
- combination editor 4 (V0 + one revision per round)
- persona reviewer 6 (2 personas × 3 rounds)
- round cultural auditor 3

With three personas it is 21. Every retry of a failed run repeats the calls from the failed node
onward, and a regenerate starts a fresh 18.

## G. What an orchestrator would be choosing between

**Universal — every run needs them:** brand profile builder (2), the scripted fallback (3),
business context (7), copywriter (11), combination editor (14), persona reviewer (15), diagnostics
(17). Removing any of these changes what the product is.

**Conditional — the orchestrator's real decisions:**

- **Evidence collection (8)** — only when the allow-list holds sources that cover this niche.
- **Market researcher (9)** — only when positioning is genuinely open; skip for a simple announcement.
- **Culture advisor (10)** — consumer brands in one local market; low value for B2B or a brand with its own voice.
- **Audience strategist (12)** — only when there are distinct buyer segments.
- **Cultural auditor (13, 16)** — where demographic or cultural claims are in play.
- **Strategist (5) and calendar planner (6)** — only for businesses that plan a rhythm, not for a single post.
- **Observation chooser (18)** — only with an approved calendar.

**What the code cannot do yet, and an orchestrator would need:** a per-business switch on any stage,
a per-stage model choice, a prompt registry instead of literals, a variable number of review rounds
(today it is exactly three), and a record of why a stage was skipped. The interview is the one place
that already adapts: it picks the field to ask about per business and stops when the profile is
answerable, between 2 and 9 questions. All four are additions, not
refactors: the graph already reads `run.next`, so conditional edges are the natural seam.
