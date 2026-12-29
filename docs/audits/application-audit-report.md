# GBridge application audit report

_29 Dec 2026. Scope: this repository (GBridge Diagnostic Centers LIMS, partner clinics, patient portal, General Hospital workspace). Ecosystem-specific items in the source briefs that do not apply to GBridge (other platforms' banners, single sign-on packages, authors, domains) were deliberately left out._

## Summary

| Area | Before | After | Evidence |
| --- | --- | --- | --- |
| Search / answer engines | Client-only SPA: crawlers saw an empty page; no robots, sitemap or structured data | 4 public pages server-rendered with titles, canonical, OG, JSON-LD @graph, answer-first summaries, visible FAQs; robots.txt, sitemap.xml, llms.txt, llms-full.txt from live data | curl of SSR HTML: 1 JSON-LD graph per page, 1 title, canonical; FAQ counts 8 / 4 / 3 |
| Security headers | None | Full set incl. nonce CSP, HSTS, noindex + no-store on app pages | Production build preview headers; no CSP violations |
| Public endpoint abuse | Partner form unlimited | Rate limited and length-checked | `security.test.ts` |
| Automation | None (only per-message scheduling) | Hourly and daily workflows with run ledger and admin "Run now" | `workflows.test.ts`; runs on local backend and from the admin screen |
| Notifications | Bell only | Live toasts, device alerts (Web Push without medical payloads), installable app | Browser test of toggle and toasts; VAPID signature test |
| Toasts | Basic | Pause on hover/focus, merge repeats, max 4, screen-reader live regions, progress bar | Browser test |
| Guidance | None | ⓘ guides on every dashboard figure and on key screens' workflows | Sweep counted tooltips on dashboards |
| Responsiveness | 1 page known to scroll sideways | 70+ routes swept at 493 px across six roles; 4 causes fixed | See implementation report |
| Worker requests | Every page load ran the Worker | 72 of 89 pages served as static files | [performance-and-cost.md](performance-and-cost.md) |
| Database reads | Dashboards and badges re-read whole tables on every change | Live reads limited to open work; lifetime figures from a snapshot | `egress.test.ts` |
| Icons | Emoji drawn by each device's font (different on every OS) | One vector icon-tile set in brand colours | Browser check, light and dark |

## Bugs found and fixed during this audit

1. `/lab/catalog` and other price tables scrolled sideways on phones: a screen-reader-only label escaped its scroll box (`Price.svelte`, choice cards, coverage chips).
2. `/patient/profile` scrolled sideways and had no page heading (grid columns without `minmax(0,1fr)`; same fix applied to account, order detail and order form layouts).
3. Hospital capitation, claims, pharmacy department stock, clinic dashboard and clinic workspace tables were not in scroll containers.
4. The partner page declared FAQ structured data without showing the FAQ on the page.
5. `static/_headers` broke the production build (the Cloudflare adapter requires it in the project root).
6. Several compile errors in the new SEO wiring (invalid placement of head tags and `{@const}`), caught by `svelte-check` before any browser test.
7. Public header stayed see-through (white icons on a pale background) when a page opened already scrolled, e.g. from a `/#how` link or a refresh.
8. Tab strips showed a stray vertical scrollbar (1 px overlap) and a thick horizontal one on phones; tab buttons had no `type`, so inside a form they would submit it.
9. The sidebar's scrollbar showed as a white strip on the navy menu in light mode.
10. The lab overview's ⓘ button would have been announced as "How Good evening, … works"; it now has a proper name.
11. App screens had no "Skip to content" link and the menu did not mark the current page for screen readers.

## Related documents

- [application-architecture.md](application-architecture.md)
- [convex-component-evaluation.md](convex-component-evaluation.md)
- [security-findings.md](security-findings.md)
- [implementation-and-test-report.md](implementation-and-test-report.md)
- [improvement-roadmap.md](improvement-roadmap.md)
- [performance-and-cost.md](performance-and-cost.md)
