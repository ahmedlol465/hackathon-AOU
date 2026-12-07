# Decision: modular backend, feature frontend, optional AI worker

Status: implemented.

## Context

One small product covers onboarding, planning, generated posts, audience critique, media and publishing. New contributors need to find a feature's HTTP entry, rules, data access and UI without following unrelated folders. Long model workflows must preserve progress and should be able to scale independently from HTTP. The existing stack is TypeScript, Express, React, LangGraph, Postgres and BullMQ.

## Decision

Group backend code by business module. A module factory wires its router, service and narrow repository. Keep shared database/provider/queue adapters as infrastructure, use explicit dependency injection, and keep services callable without Express. Put a feature's AI orchestration inside its own `ai` folder.

Use Node/TypeScript for agent orchestration and provider I/O, matching the working implementation. Actual model inference is provided through APIs. A future workload that needs Python-specific libraries, training or local GPU inference can expose its own provider adapter; the current workflows do not require that extra runtime.

Provide both embedded and separate HTTP/worker entry points from one runtime composition factory. Default to embedded development. Separate roles share durable Postgres/Redis and serialize schema startup; they can be deployed independently without splitting the domain into distributed services.

Group frontend screens and typed API clients by feature. Keep application composition/navigation/account coordination under `app` and reusable transport/session/UI under `shared`. Use public feature exports and explicit API clients for cross-feature use. Preserve current navigation behavior and UI; URL routing is a separate product decision.

## Consequences

Contributors can trace `module → router → service → repository` and `screen → feature API → shared transport`. Business ownership rules remain testable outside HTTP. Schema contracts stay shared between frontend/backend. Database implementations stay centralized to support atomic operations; module repositories expose only the capabilities they need.

There are more small files than a flat layout, but each has one named role and new features follow a repeatable pattern. Static boundary checks make the intended dependencies reviewable. This is a fit for the current product/team, not a universal architecture claim. Large infrastructure/framework migrations and distributed domain services can be evaluated against actual scaling/team requirements later.

## Verification

Regression tests cover public API behavior, the React-to-HTTP flow and generation checkpoints. Additional tests cover service ownership without HTTP, generic error serialization, shared-state requirements for separate roles, migration session cleanup, and account-response isolation. Provider/network/deployment limits remain documented separately.
