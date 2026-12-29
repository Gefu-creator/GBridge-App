# Performance and hosting cost (Cloudflare Worker requests, Convex reads)

_29 Dec 2026. Scope: this repository. Measured on the local production build and the local Convex backend; the live site was only read, not changed._

## Cloudflare Worker requests

**Before:** every full page load of any screen (first visit, refresh, bookmark, link from an email or WhatsApp) ran the Worker, because all 89 pages were served by it. Static files (`/_app/*`, icons) were already served without it.

**After:** 72 of the 89 pages are prebuilt at deploy time and served as static files, which Cloudflare does not bill as Worker requests.

| Served by | Pages |
| --- | --- |
| Static files (no Worker) | 72 app screens without an id in the address: all of `/lab/*`, `/admin/*`, `/clinic/*`, `/patient/*`, `/hospital/*` list and form screens, `/login`, `/setup`, `/setup-2fa`, `/change-password`, `/forgot-password` |
| Worker | `/`, `/tests`, `/partner`, `/verify` (server-rendered for search engines, live prices), `/robots.txt`, `/sitemap.xml`, `/llms.txt`, `/llms-full.txt`, and 13 pages with an id (`/lab/orders/[id]`, `/pay/[token]`, `/r/[code]`, …) |

How:

- `src/routes/+layout.ts`: `prerender = true`; pages that need the Worker set `prerender = false` (each `[id]`/`[token]`/`[code]` folder has a two-line `+page.ts`; public pages set it in `+page.server.ts`).
- SvelteKit refuses to prerender while the page template uses a nonce, so the pre-paint theme script moved from an inline script to `static/theme-init.js`, and the CSP mode changed from `nonce` to `auto` (nonce for Worker pages, script hashes in a `<meta>` policy for prebuilt pages).
- `_headers` adds the security headers, `X-Robots-Tag: noindex` and `Cache-Control: no-cache` to the prebuilt screens, since `hooks.server.ts` does not run for static files.
- Public pages: one Convex read of the price list per minute per Worker instance, and edge caching of public pages and crawler files (effective on a custom domain; Cloudflare has no edge cache on `*.workers.dev`).

**Verified** on the local Worker preview (`vite preview` with the Cloudflare adapter): prebuilt screens return 200 with the static headers and a CSP `<meta>` with hashes; Worker pages return the nonce CSP, `private, no-store` and `noindex`; sign-in, full loads of prebuilt screens and a full load of a page with an id all work with no CSP violations.

## Convex database reads (egress)

Convex re-runs a query and sends the result to every subscribed browser whenever any document it read changes. Queries that read whole tables therefore cost "table size × number of open screens × number of changes".

| Query | Before | After |
| --- | --- | --- |
| `orders.counts` (sidebar badges on every lab and clinic screen) | Every order ever made, on every change to any order | Only open requests, one index range per state (`by_status`, new `by_clinic_status`) |
| `dashboard.lab` (lab overview) | Every order, invoice, payment, clinic, patient and test | Open requests via the index, today's requests, the 8 newest, plus one snapshot document |
| `clinics.list` (partner clinics) | Every order of every clinic | Clinics plus the snapshot's per-clinic totals |
| `admin.systemStats` (admin console) | Every user, session and message ever sent | Active sessions via `by_expires`, failed/queued messages via `by_status`, delivered totals from the snapshot |
| `orders.list` (request lists) | Up to 1,000 rows (or every row of a status) with full timelines | Newest 300 (max 500), timeline left out |
| `dashboard.patient` | All of the patient's orders, unbounded | Bounded (500), timeline left out of the list |

The snapshot (`src/convex/lib/snapshots.ts`, table `snapshots`) is recalculated in a mutation at most every five minutes when a dashboard opens, by "Refresh" on the lab overview (at most once a minute), and daily by the *Refresh dashboard figures* automation step. Lifetime figures can therefore be up to five minutes old; the overview says when they were last updated, and work-queue figures are always live.

**Verified:** `src/tests/egress.test.ts` (5 tests): badges count only open work per lab and per clinic; lists are capped and omit the timeline; dashboard and clinic-list figures match the snapshot, the snapshot is not recomputed while fresh, new work shows live while lifetime totals wait for recalculation; the daily step recalculates; patients cannot read or refresh lab figures. In the browser, the lab overview showed "Figures updated just now" after opening, and the clinic list showed per-clinic totals.

## Alternatives considered

- `@convex-dev/aggregate` gives exact counts and sums in logarithmic time and would make lifetime figures live. It needs every write path to update the aggregate (orders, invoices, payments, messages) and a backfill. Recommended if the lab grows past roughly 50,000 requests or needs live revenue; the snapshot is simpler at today's volume.
- Paginating every list (`usePaginatedQuery`): worth doing for the request and patient lists once they routinely exceed a few hundred rows; the cap keeps reads bounded until then.
