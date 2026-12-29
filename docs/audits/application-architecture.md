# GBridge — application architecture

_Last reviewed: 29 Dec 2026. Scope: this repository only (GBridge Diagnostic Centers LIMS and General Hospital workspace)._

## Runtime picture

```
Browser (SvelteKit SPA + 4 server-rendered public pages)
   │  HTTPS (HTML, assets)                 │  WebSocket / HTTPS (live queries, mutations)
   ▼                                        ▼
Cloudflare Worker "gbridge-diagnostics"    Convex deployment (hardy-dolphin-263 in production)
  • SvelteKit server (hooks.server.ts)       • schema.ts (46 tables, indexed)
  • ASSETS binding for static files          • queries / mutations / actions per domain
  • robots.txt, sitemap.xml, llms*.txt       • crons.ts → workflows.ts (run ledger)
  • reads the public price list from Convex  • http.ts (Paystack webhook)
                                             • outbound: Resend (email), Meta (WhatsApp),
                                               Paystack, Web Push services (payload-free)
```

## Layers

| Layer | Where | Notes |
| --- | --- | --- |
| Routing and pages | `src/routes` | SvelteKit 3 file routes. Root layout sets `ssr = false`; `/`, `/tests`, `/partner`, `/verify` opt back in with `+page.server.ts` (`ssr = true`) and load the live catalogue for crawlers. |
| Shell and design system | `src/lib/components/{layout,ui}` | AppShell (sidebar, bell, account), StatCard, PageHeader, Field, Tooltip, Toaster, Modal, tables. Tailwind 4 tokens in `src/app.css`; dark mode by variable remapping. |
| Domain components | `src/lib/components/{domain,hospital,appointments}` | Order form and detail, result entry, report view, billing cards, appointment board. |
| Client state | `src/lib/stores` | Session token (localStorage), toasts, UI state. Device alerts in `src/lib/push.svelte.ts`. |
| Backend | `src/convex` | One file per domain. `lib/server.ts` holds auth guards (`requireViewer`, `requireRole`), audit, notifications and message queueing. `lib/pricing.ts` is shared with the UI so quotes match invoices. |
| Automation | `src/convex/workflows.ts`, `crons.ts` | Hourly and daily workflows, manual "Run now", run history in `workflowRuns`. |
| Edge policy | `src/hooks.server.ts`, `_headers`, `vite.config.ts` (CSP) | Security headers, indexing rules, cache policy, error logging. |

## Data flow for a lab request (core workflow)

1. Clinic, front desk or walk-in desk creates an order → `orders.create` (role and tenancy checked, prices computed with `lib/pricing.ts`).
2. Front desk confirms → invoice with a pay token; email/WhatsApp queued in `messages` and dispatched by an action.
3. Payment (cash/POS/transfer/USSD, Paystack link or webhook) → `payments`, invoice and order status updated.
4. Sample collected → bench results → certification by a licensed role → report with a 10-character verification code.
5. Delivery: clinic and patient dashboards, email, WhatsApp; anyone with the code can verify at `/r/{code}`.
6. Every state change writes `auditLogs`; users are told through `notifications` (live in the bell, as toasts, and as device alerts).

## Decisions recorded

- **Native Convex scheduling over components** for the workflow manager: the jobs are short, fixed-schedule maintenance steps that each fit in one mutation. Convex's own guidance (`node_modules/convex/docs/what-to-use-when.md`) maps "run on a fixed schedule" to built-in `crons.ts`. See `convex-component-evaluation.md`.
- **Payload-free Web Push**: health data never passes through Google/Apple/Mozilla push services.
- **SSR only for public pages**: avoids `__data.json` round trips on every app navigation while letting crawlers read the marketing pages.
