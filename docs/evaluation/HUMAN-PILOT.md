# Audience comparison pilot

This is a protocol and analysis tool, not a completed study. No human responses or accuracy results are included. Do not describe simulated audiences as confirmed or representative.

## Question and fixed setup

Does grounding personas in public source observations improve their ranking of the SAME posts relative to held-out human ratings? Does separate calibration add value? The primary comparison is evidence minus description-only Spearman rank correlation. Calibrated minus evidence is secondary. Mean absolute error on the 1–5 scale is descriptive.

Before collecting ratings, freeze one business, one target audience, a source collection date, a model/version, prompts, sampling settings, three personas per condition and 16 original posts (8 is the analysis tool's minimum). Include a range of plausible post quality, chosen before observing model or human scores. Use the same language/channel and the same original post versions in every condition. Do not evaluate successive improved versions as if they were the same stimulus.

The app's three critique rounds remain unchanged. This pilot separately rates the frozen initial drafts; later revisions are a different experiment. Diagnostics in Generation history measure a simulation, not agreement with real people.

## Participants and separation

Recruit adults from the intended audience with informed consent. Aim for 6–10 calibration participants and a separate 12–20 evaluation participants. Use pseudonymous IDs; keep contact details outside the rating dataset. Do not import private messages or individual social profiles. Use aggregate calibration findings and selected public excerpts with provenance.

Calibration interview: what matters when choosing this product, typical barriers, what makes a marketing claim trustworthy, language preferences, and two examples of useful/unhelpful messaging. Summarize themes and counterexamples without names. Calibration participants must never appear in the evaluation set. Do not use evaluation-post ratings to calibrate the personas or select prompts.

Each evaluation post needs at least three distinct holdout raters. A participant may rate several posts, in random order with condition/model labels hidden. Give each post its own random ID. Record ratings before showing any AI explanation. Participants can skip a post; replace missing coverage by collecting more responses rather than inventing values.

## Three conditions

| Condition ID | Allowed inputs | Excluded inputs |
| --- | --- | --- |
| description | Same business brief and target audience description | Public evidence, calibration responses, holdout ratings |
| evidence | Same brief plus a frozen set of public source excerpts | Calibration responses, holdout ratings |
| calibrated | Same brief, same source excerpts, aggregate calibration findings | Holdout ratings |

The runtime app implements hypothesis/evidence generation. It does not yet provide a participant recruitment or calibration UI. To conduct all three pilot conditions, prepare separate frozen persona cards using the same model and reviewer rubric, with only the allowed inputs above. Do not claim condition C is implemented as an automatic product workflow.

Reuse each condition's persona cards across all evaluation posts; do not recreate them to suit individual posts. Keep persona count/model settings/cultural audit procedure identical across conditions. Archive original cards, evidence IDs, prompts, raw ratings and audit failures. Fix model-generated stereotypes before freezing the pilot, using the same procedure for every condition; document changes. Avoid tuning after seeing holdout results.

## Rating form

For each post, rate 1–5:

1. Clarity: 1 = cannot understand the message, 3 = understandable with ambiguity, 5 = clear message and next step.
2. Relevance: 1 = unrelated to my needs, 3 = partly relevant, 5 = directly addresses a real need.
3. Trust: 1 = implausible/unsupported claim, 3 = uncertain, 5 = credible given the information shown.

Optional comment: what would you change, and why? Do not interpret the ratings as purchase probabilities. Use the same rubric for human and synthetic reviewers. The composite score is the unweighted mean of the three dimensions. A condition's post score is the unweighted mean of its three persona composites; this is an experimental choice, not a demographic weighting claim.

## Data and execution

Copy `ratings.template.json` and fill it with REAL responses and frozen model aggregates. Each human entry is `{ "participantId": "holdout-001", "postId": "post-001", "score": 3.67 }`. Each synthetic entry is `{ "condition": "evidence", "postId": "post-001", "score": 3.33 }`. Include all three conditions for every post. Preserve raw dimension ratings separately. The template is intentionally empty and will fail validation until data is collected.

Run `npm run evaluate:audience -- path/to/ratings.json`.

The tool rejects calibration/evaluation overlap, duplicate human ratings, duplicate condition/post aggregates, insufficient per-post human coverage and mismatched post sets. It computes tie-aware Spearman and mean absolute error, then a deterministic paired bootstrap over posts for correlation differences. Constant-rank comparisons are null, not zero. Bootstrap intervals are exploratory: they condition on recruited participants and do not account for broader population uncertainty or fully model repeated raters. Keep individual participant data for a larger follow-up with an appropriate hierarchical analysis.

Report sample sizes, missingness, model/prompt version, sources, correlation, error, uncertainty and failures. If evidence does not outperform description-only, report that result. Never fill in an attractive correlation or reuse holdout ratings for iteration while calling them independent evaluation.
