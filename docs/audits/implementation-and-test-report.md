# Implementation and test report

_29 Dec 2026. Everything below ran on the local backend; nothing was deployed to the live site or live Convex in this cycle._

## Automated checks

| Check | Result |
| --- | --- |
| `npm run check` (svelte-check, 5,401 files) | 0 errors, 0 warnings |
| `npm run typecheck:convex` | clean |
| `npm test` | 10 files, **93 tests passed** (75 before this cycle + 18 new: 10 workflow / device-alert, 3 public-endpoint, 5 database-read tests) |
| `vite build` (live config) | succeeds; CSP `connect-src` contains the production Convex https and wss origins |
| `vite build --mode localprod` + Worker preview | succeeds; 72 app screens prebuilt as static files with a hash-based CSP; merged `_headers` keeps the adapter's immutable-cache rule for `/_app/immutable/*` |

## Browser verification (in-app browser, 493 px wide viewport)

| Area | What was checked | Result |
| --- | --- | --- |
| Production build + CSP | Sign-in, 12 lab pages, security-policy-violation listener, JS error listener | No violations, no errors |
| Lab (front desk) | 12 nav routes + new request, walk-in, onboard clinic, appointments, catalogue | All render; catalogue overflow fixed |
| Patient | 7 routes | All render; profile overflow and heading fixed |
| Clinic admin | 10 routes + patient, request and report detail pages | All render, no overflow |
| Super admin | 6 admin routes + 23 hospital routes | All render; capitation overflow fixed |
| Public | `/`, `/tests` (with `?q=` prefill), `/partner`, `/verify`, `/r/{unknown}` | Render; server HTML has title, canonical, JSON-LD, FAQ |
| Crawler files | robots.txt, sitemap.xml, llms.txt, llms-full.txt, manifest | 200 with correct content types; content from the live catalogue |
| Automations | "Run all now", live run table, toast | Both workflows succeeded, table updated live |
| Device alerts | Bell toggle, permission-denied path | Correct warning toast (the test browser denies notification permission) |

## Limits of this verification (honest notes)

- **Service worker / Web Push end to end:** the in-app browser refused to register the service worker on any origin except the approved dev preview (the same unchanged file failed from a plain static server too), and it denies notification permission. Registration was confirmed on the dev server; push delivery is covered by the VAPID signature test only. Please test "Device alerts" once on a phone after deploying with VAPID keys.
- **Live edge:** headers and CSP were verified on the local Worker preview, not on Cloudflare's network.
- **Dark mode / desktop width** were not re-swept page by page in this cycle (no layout code specific to them changed beyond the ⓘ and toast styles, which use theme variables).

## Files added or changed (high level)

Backend: `workflows.ts`, `crons.ts`, `push.ts`, `lib/workflows.ts`, `lib/rateLimit.ts`, schema (workflowRuns, pushSubscriptions, rateLimits, expiry indexes, `remindedAt`, `priceUpdatedAt`), `catalog.publicList`, hardening in `clinics.ts`, `notifications.ts`, `http.ts`, `lib/server.ts`.
Web: `hooks.server.ts`, `vite.config.ts` (CSP), SEO library and components, public page server loads, crawler routes, Toaster/toast store, Tooltip, hints, device alerts, Automations page, layout fixes, `_headers`, manifest, icons, OG image, service worker.
Tests: `workflows.test.ts`, `security.test.ts`. Docs: README sections and this folder.
