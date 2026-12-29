# Convex component evaluation

_29 Dec 2026. Convex 1.52, convex-svelte 0.15. Source of truth for what to use: `node_modules/convex/docs/what-to-use-when.md` (shipped with the installed version)._

No `@convex-dev/*` component is installed today (`node_modules/@convex-dev` does not exist). Each need below was checked against the installed guidance and against what GBridge actually does.

| Need in GBridge | Recommended by installed docs | Decision | Why |
| --- | --- | --- | --- |
| Hourly / daily maintenance jobs | Built-in `crons.ts` ("Run on a fixed schedule") | **Adopted (built-in)** — `src/convex/crons.ts` | Fixed schedules, short steps. |
| Run history, per-step status, "Run now" | `@convex-dev/workflow` is for durable multi-step processes that wait days or for events | **Not adopted** — own ledger in `workflowRuns` + `workflows.execute` | Each step finishes in one transaction in well under a second; there is nothing to wait for or resume. A table the admin screen subscribes to gives live progress with no extra dependency. Revisit if a workflow ever needs `sleep`/`awaitEvent` (e.g. "chase unpaid invoice after 3 days, then 7"). |
| Rate limiting public mutations | `@convex-dev/rate-limiter` | **Not adopted yet** — small fixed-window helper `lib/rateLimit.ts`; sign-in keeps its per-email lockout table | One signed-out mutation needs a cap today (`clinics.apply`). Recommended if more limits are added (per-user quotas, token buckets with sharding under load). |
| Retrying flaky outbound calls (Resend, WhatsApp, Paystack verify) | `@convex-dev/action-retrier` / `workpool` | **Partly covered** — "Retry stuck messages" step re-dispatches messages queued 10+ minutes; failed messages can be retried from the Message Outbox | Volumes are low. A workpool becomes worthwhile with bulk sends (e.g. monthly statements). |
| Reacting to writes (denormalised counters) | convex-helpers Triggers | **Not needed** | Counters are maintained in the mutations that write. |
| Backfills / schema changes | `@convex-dev/migrations` | **Not needed now** | All schema additions this cycle are optional fields or new tables/indexes. Use it for the first non-optional field change. |
| Caching paid API results | `@convex-dev/action-cache` | **Not needed** | No paid lookups. |
| Dashboard counts and sums without reading whole tables | `@convex-dev/aggregate` | **Not adopted yet** — stored snapshot (`lib/snapshots.ts`) for lifetime figures + index ranges for open work | At today's volume a five-minute snapshot is simpler and needs no change to every write path. Adopt when live revenue is needed or volume passes ~50k requests. See [performance-and-cost.md](performance-and-cost.md). |

## Verification

- `npm run typecheck:convex` — clean.
- `npm test` — workflow tests cover: admin-only access, duplicate-run refusal, every step's behaviour (reminders sent once, expiry, offers removed, overdue digest, clean-up keeps live sessions and active lockouts), plus device-alert subscriptions and VAPID signature validity.
- Both workflows were run on the local Convex backend (`convex run workflows:scheduled …`) and from the admin screen; all steps succeeded and appeared live.
