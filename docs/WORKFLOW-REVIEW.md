# Workflow review

Reviewed on 2026-12-07. This records the scope of code review and automated verification; it is not a guarantee of live provider behavior.

## Covered paths

- Registration/login, required onboarding fields, account/business ownership and stale responses after switching.
- Interview, profile, strategy approval, calendar generation/editing/approval, and locked steps.
- Post creation, optional evidence, fixed personas, exactly three review/revision rounds, history, retry checkpoints and regeneration.
- Post editing/approval, image generation/review, export, manual publication and metrics.
- Arabic/English labels, document direction, keyboard navigation, safe model-text rendering and friendly failure messages.

## Findings corrected in this follow-up

- Password visibility now uses an accessible eye button, preserves the entered value, never submits the form and resets to hidden when changing auth modes.
- Shared action handling suppresses overlapping calls from the same mounted control until the active call finishes, including failure recovery. This is a client-side guard, not server-wide idempotency.
- The post composer resets after successful creation even if refreshing the displayed data fails; it does not offer to resubmit the already-created post automatically.
- Image generation accepts both ready drafts and approved posts, matching the gallery's existing behavior. Published posts cannot generate more images, and their cards no longer offer that action.
- Post requests reject whitespace-only briefs and require future, timezone-qualified ISO timestamps for later publishing. Existing saved records remain readable.
- Workspace feature state resets when the selected business changes.
- Scheduled-time controls explicitly explain that publication still requires a manual action.

## Remaining boundaries before production

- No automatic publishing scheduler currently consumes `publishAt`. Without a configured platform adapter, publishing records a manual publication; it does not upload to a social network.
- Instagram direct publishing is not implemented. The existing adapter rejects it because public image hosting/container publication is not wired. Facebook calls have mocked request tests, not live-account validation.
- Client guards do not prevent two devices/workers from issuing concurrent publication or image requests. Before enabling live publishing at scale, add durable publication idempotency/reconciliation and atomic image quota enforcement. A provider may succeed before a timeout or failed database write, so a blind retry can duplicate an external post.
- Live model output quality, real Redis/Postgres recovery and provider quotas need environment-specific integration tests. Current automated tests use scripted models and isolated storage/provider fixtures.
- AI personas and cultural reviews are simulations; incomplete reviews are not approvals, and no fourth review of the final revision is added.
