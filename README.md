# GBridge Diagnostic Centers — Laboratory Management System

Referral-first LIMS and electronic reporting for GBridge Diagnostic Centers, plus a full **GBridge General Hospital** workspace (out-patients, in-patients, pharmacy, billing and NHIS / HMO insurance) that sends its investigations straight to the lab. The LIMS covers partner-clinic referrals, manual referrals from non-partner facilities, walk-in patients, flexible partner discounts, invoicing and payments, professionally certified reports delivered to the clinic dashboard, the patient's WhatsApp and email, and as a verifiable PDF.

**Stack:** SvelteKit 3 (Svelte 5 runes) · Convex (database, functions, scheduler, HTTP actions) · Tailwind CSS 4 · Cloudflare Workers (adapter-cloudflare) · jsPDF · Resend (email) · WhatsApp Cloud API · Paystack.

---

## Quick start (local)

```bash
npm install
npx convex dev          # terminal 1 — local Convex backend, writes .env.local
npx convex env set DEMO_MODE true   # once, local only: allows demo data and test payments
npm run dev             # terminal 2 — http://localhost:5173
```

Then open `http://localhost:5173/setup` and either:

- **Production start** — create the owner (super administrator) account and the default test catalog, or
- **Load demo data** — 3 partner clinics with discount rules, 1 pending application, 8 patients, 10 requests at every stage, and one account per role.

Demo accounts (local demo data only — never use in production). The sign-in page lists them in development mode. Accounts in sensitive roles (see [Account security](#account-security)) are asked to set up two-step sign-in the first time, so have an authenticator app ready:

| Role | Email | Password |
| --- | --- | --- |
| Super admin | admin@gbridgelab.com | Admin@12345 |
| Lab manager | manager@gbridgelab.com | Manager@12345 |
| Lab scientist | scientist@gbridgelab.com | Scientist@12345 |
| Pathologist (certifier) | pathologist@gbridgelab.com | Patho@12345 |
| Front desk | frontdesk@gbridgelab.com | Desk@12345 |
| Accounts | accounts@gbridgelab.com | Accounts@12345 |
| Partner clinic admin | admin@medirest.ng / admin@lifespring.ng | Clinic@12345 |
| Patient | amaka.obi@example.com | Patient@12345 |

**Hospital demo data.** After the lab demo data is loaded, run:

```bash
npx convex run hospital/seed:demo
```

It adds the hospital tariff, 6 wards with 36 beds, 22 pharmacy items (some low or close to expiry), NHIA, a state scheme and two HMOs with plans, insured patients, today's OPD queue, two admissions, prescriptions, pre-authorisations, claims at every stage, capitation, tasks and this week's duty roster. Hospital accounts (local demo data only):

| Role | Email | Password |
| --- | --- | --- |
| Medical Director / hospital admin | md@gbridgehospital.com | Hospital@12345 |
| Doctor | doctor@gbridgehospital.com / doctor2@gbridgehospital.com | Doctor@12345 |
| Nurse | nurse@gbridgehospital.com | Nurse@12345 |
| Pharmacist | pharmacist@gbridgehospital.com | Pharma@12345 |
| NHIS officer | nhis@gbridgehospital.com | Nhis@12345 |
| Records / front desk | records@gbridgehospital.com | Records@12345 |

Without provider keys, emails and WhatsApp messages are recorded as **simulated** in the Message Outbox, and, with `DEMO_MODE=true`, payments run in **sandbox mode** (no card is charged). Everything else works end to end.

`DEMO_MODE` must stay unset on a live deployment: without it, demo data cannot be loaded and nobody can mark an invoice paid without a real payment.

### Useful scripts

`npm test` runs the backend tests (billing, claims, stock, pricing, appointments, sign-in security, workflows, device alerts, public-endpoint limits). GitHub Actions runs them with the type checks and build.

| Script | What it does |
| --- | --- |
| `npm run dev` | SvelteKit dev server |
| `npm run dev:convex` | Convex dev backend + function watcher |
| `npm run check` | Type-check every Svelte and TS file |
| `npm run live` | Build and serve on port 5180 against the backend in `.env.production.local`. Use this, not `vite dev --mode production`, which would also repoint the dev server on 5173 |
| `npm run build` | Production build (Cloudflare Worker + static assets) |
| `npm run deploy:convex` | Deploy Convex functions to your production deployment |
| `npm run deploy:web` | Build and publish the website to Cloudflare Workers |
| `npm test` | Backend tests (convex-test + Vitest) |
| `npm run typecheck:convex` | Type-check the Convex functions |
| `npm run vapid` | Print a fresh VAPID key pair for device alerts (set them with `npx convex env set`; never commit them) |

---

## Portals and navigation

| Portal | Path | Who | Highlights |
| --- | --- | --- | --- |
| Public site | `/` | Everyone | Landing page with hamburger sidebar navigation, test catalog & prices (`/tests`), partner application (`/partner`), report verification (`/verify`, `/r/{code}`), invoice payment links (`/pay/{token}`) |
| Lab | `/lab` | Lab staff | KPI dashboard, all requests, new request, walk-in desk (vitals + complaints + diagnosis), bench worklist & certification queue, patients, partner clinics (onboard, review applications, users, practitioners, discounts), billing & payments, test catalog editor, message outbox |
| Admin console | `/admin` | Super admin, lab manager | Users & roles, password resets, test pricing & public offers, automations (workflow runs, "Run now"), audit trail, lab profile/billing/delivery settings, integration status |
| Clinic | `/clinic` | Partner clinic users | Referral dashboard, refer a patient, patients, certified results, doctors & nurses, partner discounts (read-only), invoices, clinic profile & team |
| Patient | `/patient` | Patients | Health dashboard, test progress, certified reports + PDF, invoices with in-app payment, profile |
| General Hospital | `/hospital` | Medical director, doctors, nurses, pharmacists, NHIS officers, records (super admin too) | See below |

Every portal shares the same shell: collapsible gradient sidebar, mobile drawer, live badges, notification bell and account menu. Sign-in redirects each role to its own portal. First sign-in with a temporary password forces a password change.

## Account security

- **Self-service password reset** — "Forgot password?" on the sign-in page emails a single-use link (`/reset-password/{token}`) valid for 30 minutes. Only a SHA-256 hash of the token is stored; requesting a new link cancels older ones; at most 3 links per account per hour; the response never reveals whether an email is registered. A reset signs the account out everywhere and sends a security notice. In development (no `RESEND_API_KEY`) read the link with `npx convex data messages --limit 3`.
- **Two-step sign-in (TOTP)** — any user can turn it on from *My account*: scan a QR code with Google/Microsoft Authenticator, 1Password, Authy etc., confirm a code, and save 10 single-use recovery codes (stored hashed). Sign-in then asks for a 6-digit code or a recovery code; a code can't be reused. Super admins can reset another user's 2FA from *Users & roles* (lost phone); every change is audited and emailed to the owner.
- **Required two-step sign-in** — super admins, lab managers, scientists, pathologists, radiologists, the Medical Director and NHIS officers must set it up before they can use the app. The server refuses their requests until they do, and they cannot turn it off. A super admin can switch the rule off in *Admin → Settings*. If the only super admin loses both phone and recovery codes, whoever runs the deployment can use `npx convex run auth:resetTwoFactorByEmail '{"email":"name@example.com"}'`.
- **Account lockout** — 5 wrong passwords or codes within 15 minutes pause sign-in for that email address for 15 minutes. The owner is emailed, a password reset lifts the lock, and admins can unlock from *Users & roles* or *Staff*. Unknown addresses get the same responses as real ones.
- **Password policy** — at least 8 characters with letters and numbers, checked on the server.
- **Outbox redaction** — messages that carry temporary passwords or reset links show as hidden in the Message Outbox, and their content is removed from the database once a real provider delivers them.

## Public site, search and answer engines

The four public pages (`/`, `/tests`, `/partner`, `/verify`) are rendered on the server so search engines and AI answer engines can read them without running JavaScript. Every other page stays a client-side app and is marked `noindex`.

- **Head tags** — `src/lib/components/SEO.svelte` sets the title, description, canonical URL, Open Graph and Twitter cards on each public page. The share image is `static/og-image.png`.
- **Structured data** — one JSON-LD `@graph` per page (`src/lib/seo/schema.ts`): `DiagnosticLab`, `WebSite` with a search action into `/tests?q=`, `WebPage` with breadcrumbs, `FAQPage`, and on `/tests` an `ItemList` of every test with its naira price (the discounted price and its end date when an offer runs).
- **Answer-first content** — each public page opens with an "In short" summary and uses question-style headings, followed by a visible FAQ. The FAQ text in `src/lib/seo/faq.ts` is the same text used in the JSON-LD.
- **Crawler files** — `/robots.txt` (allows the main AI crawlers by name and blocks the private portals), `/sitemap.xml` (the prices page's `lastmod` follows the latest price change), `/llms.txt` (a short guide for language models) and `/llms-full.txt` (the full live price list and FAQ). All four use the site's own address, so they stay correct on a custom domain.
- **AI crawler log** — when a known AI crawler reads a public page, the Worker logs an `ai_crawl` line (visible in Cloudflare Workers logs).

## Security headers and hardening

- `src/hooks.server.ts` adds `X-Content-Type-Options`, `X-Frame-Options: DENY`, `Referrer-Policy`, `Permissions-Policy`, `Cross-Origin-Opener-Policy`, HSTS (on HTTPS) and `X-Robots-Tag` to every response, and sets `Cache-Control: private, no-store` on every app page. `_headers` (project root) does the same for static files.
- **Content-Security-Policy** — generated by SvelteKit for production builds (`vite.config.ts`, mode `auto`): pages the Worker renders get a fresh script nonce per request; the prebuilt app screens carry the same policy as a `<meta>` tag with script hashes. Scripts load only from the site itself (the theme script is the static file `static/theme-init.js`, not inline); network connections only to the site and the Convex deployment; framing is refused.
- **Errors** — unexpected server errors are logged with a short reference and shown to the visitor as a generic message with that reference; stack traces never reach the browser.
- **Public endpoints** — the partner application form is rate limited (`src/convex/lib/rateLimit.ts`) and its fields are length-checked; the Paystack webhook signature is compared in constant time and malformed bodies are refused. Sign-in lockout and the password-reset cap are described under *Account security*.
- The full assessment is in [docs/audits/security-findings.md](docs/audits/security-findings.md).

## Automations

`src/convex/workflows.ts` is a small workflow manager on Convex's own scheduler and crons (`src/convex/crons.ts`). Every run is recorded in the `workflowRuns` table with the result of each step, and shown live on **Admin → Automations**, where an administrator can also start any workflow immediately ("Run now" / "Run all now").

| Workflow | Schedule | Steps |
| --- | --- | --- |
| Reminders & delivery | Every hour (minute 5) | Remind patients about confirmed lab appointments in the next 24 hours (once each) · cancel appointment requests whose time passed unapproved and tell both sides · re-send messages stuck in the queue for 10+ minutes |
| Daily operations | 06:00 Lagos time | Remove expired public offers from the catalogue · send one overdue-invoice digest to management and accounts · flag past appointments with no outcome · recalculate the dashboard figures · security clean-up (expired sessions, old reset links and sign-in challenges, stale lockout counters, run history older than 90 days) |

Each step is its own transaction with bounded reads, so a failing step is recorded and never undoes or blocks the others. A workflow cannot be started twice at once.

## Notifications, toasts and ⓘ guides

- **Toasts** — one toast system for the whole app (`src/lib/stores/toast.svelte.ts`). Toasts pause while hovered or focused, repeated messages merge with a counter, at most four show at once, and errors are announced to screen readers immediately while other toasts wait politely.
- **Live notifications** — a new in-app notification appears as a toast the moment it arrives (with an *Open* button when it links somewhere).
- **Device alerts** — the bell menu has a *Device alerts* switch. It asks for permission only when the user turns it on. With VAPID keys configured on Convex, alerts arrive even when GBridge is closed (Web Push). Pushes carry **no medical details**: the phone shows a generic "You have a new notification" and opening it shows the real one inside the signed-in app. Without VAPID keys, alerts still appear while a GBridge tab is open in the background. Signing out removes the browser's subscription.
- **ⓘ guides** — every dashboard figure has an ⓘ explaining what it counts (`src/lib/hints.ts`), and key screens (pricing, discounts, requests, results, billing, appointments, claims, pre-authorisation, audit, automations) explain their workflow from the page title. They open on hover, keyboard focus or tap, and close with Escape.
- **Installable app** — `static/manifest.webmanifest` and the icons in `static/icons/` let staff install GBridge on a phone or desktop. The service worker (`static/sw.js`) caches nothing, so a deploy is never hidden behind an old copy.

## Keeping hosting costs low

Two things are billed by usage: Cloudflare Worker requests and Convex database reads (egress). Both are kept small by design.

- **Prebuilt app screens** — the 72 app screens without an id in the address (`/lab`, `/lab/orders`, `/admin/users`…) are built once at deploy time and served as static files (`export const prerender = true` in `src/routes/+layout.ts`). Opening or refreshing them never runs the Worker. The Worker handles only the four public pages, the crawler files, and pages with an id (`[id]`, `[token]`, `[code]` folders opt out with `prerender = false`). After the first load, moving around the app happens in the browser and talks to Convex directly.
- **Static file rules** — `_headers` gives the prebuilt screens the same security headers as Worker pages, plus `noindex` and `Cache-Control: no-cache` (so a new deploy shows up on the next visit).
- **Public pages** — the price list is read from Convex at most once a minute per Worker instance (`src/lib/server/catalog.ts`), and public pages and crawler files are kept in Cloudflare's edge cache for a few minutes (`src/hooks.server.ts`; this takes effect on a custom domain — `*.workers.dev` has no edge cache).
- **Live queries read only open work** — sidebar badges and the work-queue cards count only requests that are still in progress, through the `by_status` / `by_clinic_status` indexes. Finished requests are never re-read for a badge.
- **Lifetime figures come from a snapshot** — revenue, discounts, top tests, partner-clinic totals and message totals need every order, invoice and payment, so they are calculated in one place (`src/convex/lib/snapshots.ts`) and stored in the `snapshots` table. The snapshot is recalculated when the lab overview, the partner-clinic list or the admin console opens and it is more than five minutes old, by the *Refresh* button on the lab overview, and every morning by the Daily operations automation. Live screens read that one small document instead of whole tables.
- **Lists are capped** — request lists return the newest 300 (at most 500) and leave out the step-by-step timeline, which only the request page needs.
- Details and measurements: [docs/audits/performance-and-cost.md](docs/audits/performance-and-cost.md).

## Icons

Screens describe ideas with emoji (`src/lib/emoji.ts`), but emoji fonts look different on Windows, Android and iPhone. `src/lib/components/ui/Glyph.svelte` draws each one as a vector icon on a lit, shaded tile in a brand colour (`src/lib/glyphs.ts` maps emoji to icons and colours), so stat cards, the sidebar, empty states, toasts, appointment cards and the home page look the same on every device. The icons are inline SVG from the Lucide set the app already uses: no image files and no extra requests. Server-written notification titles that start with an emoji get the same treatment (`EmojiText.svelte`). To add one, map the emoji in `glyphs.ts`; an unmapped emoji still shows as itself.

## Light and dark theme

The sun/moon button in every header switches themes. The app follows the device setting until the user picks one, then remembers it in the browser (`gbridge.theme`). Dark mode works by remapping the colour variables under `html.dark` in `src/app.css`, so pages need no per-element `dark:` classes; wrap anything that must stay light (like the printable report) in `.theme-light`.

## Core workflow

```
requested → confirmed (invoice issued) → sample_collected → processing
          → awaiting_certification → certified (report + verification code) → delivered
```

1. **Request** — created by a partner clinic (practitioner required, saved or entered), by the lab for a manual referral (referring facility recorded), or at the walk-in desk (optional clinical assessment).
2. **Confirm** — prices are locked and the invoice is issued. Patient-pays invoices send a payment link by email/WhatsApp. Post-paid clinics are billed on account.
3. **Payment** — Paystack checkout or sandbox, payment link or in-app, or front-desk payment recorded by staff. Every successful payment emails the patient, the clinic and GBridge operations.
4. **Sample → processing → results** — numeric results are flagged H/L against reference ranges; option results are flagged abnormal; narrative reports for imaging.
5. **Certification** — only certifier roles with a council licence number on their profile. The signer, title and licence are embedded in the report with a QR verification code.
6. **Delivery** — the clinic dashboard and email, the patient's WhatsApp and email, and the PDF download. Anyone can verify authenticity at `/r/{code}`.

## Discounts

GBridge sets discounts per partner clinic as a **percentage** or a **fixed Naira amount**:

- **Specific test** beats **test category**, which beats **all tests**. One rule applies per test.
- **Combined tests (whole request)**: an extra discount on the subtotal after item discounts, with optional minimum number of tests or minimum value.
- Optional expiry date and label. Clinics see their rules on their dashboard and the savings on every quote, invoice and dashboard.
- Lab managers can override per request (one-off adjustments) before confirmation.

## General Hospital workspace

A separate workspace at `/hospital` with its own sidebar, dashboards and roles. It shares patient records with the lab, so every investigation a doctor orders becomes a lab request and the certified result comes back to the visit or admission.

| Module | Path | What it does |
| --- | --- | --- |
| Overview | `/hospital` | Today's OPD load, bed occupancy, collections, NHIS receivables, 7-day visits, payer mix, live queue and ward occupancy |
| Appointments | `/hospital/appointments` | All / cancelled / rescheduled tabs, status counts, booking with a per-doctor clash check, reschedule, cancel, no-show, check-in |
| Out-patients (OPD) | `/hospital/opd`, `/opd/history`, `/opd/{id}` | Check-in with payer and eligibility, queue numbers, triage (vitals + urgency, emergencies first), consultation (complaint, history, examination, ICD-10 diagnoses, plan), notes, prescriptions, lab requests, admit, complete |
| In-patients (IPD) | `/hospital/ipd`, `/ipd/admissions`, `/ipd/wards`, `/ipd/{id}` | Live bed board, admissions (insured admissions need a PA code), ward rounds and nursing notes with a vitals chart, medication orders, investigations, bed transfer (bills the previous ward), discharge summary (bills bed days + nursing care, bed goes to cleaning), ward and bed setup |
| Patients | `/hospital/patients`, `/patients/{id}` | Registration and a full chart: visits, admissions, prescriptions, results, bills, notes, appointments, insurance cover, outstanding balance |
| Lab Management | `/hospital/labs`, `/labs/new`, `/labs/{id}` | Completed / in progress / pending counts, regular vs visiting patients, lab vs imaging, new test requests (staff or visiting doctor), charged to the hospital bill |
| Pharmacy | `/hospital/pharmacy/prescriptions`, `/prescriptions/new`, `/inventory` | Prescription form (frequency × days suggests the quantity), dispensing with stock and allergy checks (blocks expired batches) that bills the patient; inventory with stock value, expected profit, low-stock and expiry alerts, restock, transfer to departments, write-offs, stock history, department stock and stock requests |
| NHIS & Insurance | `/hospital/nhis`, `/enrolees`, `/preauth`, `/claims`, `/capitation`, `/hmos` | Receivables aging and claims pipeline; eligibility check by enrolee number (dates, status, primary facility, annual limit, dependants); enrolment of principals and dependants; PA requests and HMO decisions; claims from finished visits / discharged admissions, batch submission, vetting, queries, approval, part / full payment, printable claim form; capitation expected vs received; insurers and plans (coverage, co-pays, capitation rate, PA threshold, annual limit) |
| Billing & Cashier | `/hospital/billing` | One running bill per visit or admission, insured lines split into insurer share and patient co-pay, payments, walk-in service bills, voids (admin) |
| e-Shift | `/hospital/shifts` | Weekly duty roster by department, assign shifts, clock in / out, absence |
| Tasks | `/hospital/tasks` | Board of to do / in progress / done with assignee, priority, due time and linked patient |
| Service Mgt | `/hospital/services` | Hospital tariff with NHIS tariff and cover flag |
| Org Mgt | `/hospital/staff` | Staff accounts, roles, departments, licences, 2FA status, on-duty status, suspend / re-activate |

A claimed bill is frozen: later charges for the same visit or admission go on a new bill, so nothing slips past the claim.

## Unique IDs

Clinics `GBC-00001` · Patients `GBP-2026-000001` · Requests `LAB-ORD-YYYYMMDD-XXXX` · Invoices `INV-2026-000001` · Reports `RPT-YYYYMMDD-00001` + a 10-character verification code.

Hospital: visits `OPD-2026-000001` · admissions `ADM-2026-000001` · prescriptions `RX-2026-000001` · bills `HB-2026-000001` · claims `CLM-2026-000001` · PA requests `PAR-2026-00001` · appointments, stock requests and receipts likewise.

## Architecture

```
src/
  convex/                 Backend (Convex functions + schema)
    schema.ts             Tables, indexes and shared validators
    lib/constants.ts      Single source for every dropdown vocabulary (roles, councils, test categories, sample types …)
    lib/pricing.ts        Discount engine + result flagging (shared with the UI for live quotes)
    lib/server.ts         Auth helpers, role guards, ID sequences, settings, audit, notification + message queueing
    lib/billing.ts        Invoices, payment application, notification fan-out
    auth.ts               Session-token auth (PBKDF2), password reset, two-step sign-in
    lib/totp.ts           RFC 6238 authenticator codes and recovery codes (Web Crypto)
    orders.ts             Request lifecycle, results, certification, delivery
    clinics.ts patients.ts discounts.ts billing.ts reports.ts admin.ts dashboard.ts catalog.ts messaging.ts
    http.ts               Paystack webhook (HMAC-SHA512 verified, constant-time compare)
    workflows.ts crons.ts Workflow manager, run ledger and schedules (Admin → Automations)
    lib/workflows.ts      Workflow and step definitions shared with the admin screen
    push.ts               Device alerts: push subscriptions and payload-free Web Push (VAPID, Web Crypto)
    lib/rateLimit.ts      Fixed-window limits for signed-out mutations
    lib/snapshots.ts      Lifetime dashboard figures (stored snapshot) and live open-work counts
    lib/hospital.ts       Hospital vocabularies (departments, triage, wards, drugs, payers, NHIS schemes, claim states …)
    lib/hospitalServer.ts Insurance cover lookup, insurer / patient split, running bills
    hospital/             common (dashboard, chart, staff) · opd · ipd · pharmacy · labs · billing · nhis · ops (tasks, roster) · seed
  lib/
    components/ui         Design-system primitives (Modal, StatCard, Tabs, charts …)
    components/domain     Feature components (OrderForm, OrderDetail, ResultEntry, ReportView, ClinicForm, DiscountManager …)
    components/hospital   PayerFields, VitalsFields, BillCard, PrescriptionForm, LabRequestForm, AdmitModal …
    components/layout     AppShell and Logo
    utils/pdf.ts          Report and invoice PDFs (letterhead, tables, QR verification)
    nav.ts                Navigation for every portal
    hints.ts              ⓘ guide text for dashboard figures
    glyphs.ts             Emoji → vector icon tiles (with components/ui/Glyph.svelte)
    push.svelte.ts        Browser side of device alerts
    seo/                  Site facts, public-page list, FAQ text and JSON-LD builders
    server/               Server-only helpers for the public pages (live catalogue, text responses)
  routes/                 Public pages + /lab, /admin, /clinic, /patient, /hospital route trees
                          robots.txt, sitemap.xml, llms.txt, llms-full.txt are generated routes
  hooks.server.ts         Security headers, indexing rules, cache policy, error logging
  env.ts                  SvelteKit 3 explicit environment variables (PUBLIC_CONVEX_URL)
```

**Security model.** Passwords are PBKDF2-hashed; reset tokens, login challenges and recovery codes are stored only as SHA-256 hashes. Every Convex function takes the session token and enforces role and tenancy server-side. Clinic users only see their own clinic's patients, requests and invoices. Patients only see their own records. Results are hidden from clinics and patients until certified. Sessions expire after 7 days and are revoked on suspension. Every state change is written to the audit trail.

## Going to production

1. **Convex:** create a project (`npx convex login`, then `npx convex deploy`). Do not set `DEMO_MODE`. Set the backend environment variables:
   ```bash
   npx convex env set SITE_URL https://your-domain
   npx convex env set RESEND_API_KEY re_xxx
   npx convex env set EMAIL_FROM "GBridge Diagnostics <results@your-domain>"
   npx convex env set WHATSAPP_TOKEN xxx
   npx convex env set WHATSAPP_PHONE_NUMBER_ID xxx
   npx convex env set PAYSTACK_SECRET_KEY sk_live_xxx
   ```
   Point the Paystack webhook to `https://<deployment>.convex.site/paystack/webhook`.
   Optional, for device alerts while GBridge is closed: run `npm run vapid` and set the three values it describes (`VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT=mailto:...`) with `npx convex env set`. Keep the private key out of the repository.
2. **Cloudflare:** put `PUBLIC_CONVEX_URL` (the production Convex URL) in `.env.production.local`, sign in once with `npx cf auth login`, then `npm run deploy:web`. It builds the site and publishes it, pages and static assets together, as the Worker `gbridge-diagnostics`. Then set `SITE_URL` on the production Convex deployment to the site's address. The live site is https://gbridge-diagnostics.godwinefu.workers.dev.
3. Sign in at `/setup` on the production URL to create the owner account. Do not load demo data in production.
4. **Search and answer engines (manual steps):** after moving to a custom domain, submit `https://your-domain/sitemap.xml` in Google Search Console and Bing Webmaster Tools. Real contact details (address, phone, opening hours, accreditation numbers) are not invented by the app: add them to the lab profile in *Admin → Settings* and to `src/lib/seo/site.ts` before relying on the structured data for local search.
5. WhatsApp: business-initiated messages need **approved message templates** in Meta Business Manager. The dispatcher currently sends text messages, which Meta only delivers inside a 24-hour customer-service window (see roadmap).

---

## Follow-up roadmap (brainstorm)

### Next up (high value, low effort)
- **WhatsApp templates**: switch the dispatcher to approved templates (`results_ready`, `invoice_issued`, `payment_received`) and attach the PDF as a document message.
- **Store PDFs** in Convex file storage or Cloudflare R2 at certification, so email and WhatsApp carry a signed link to the exact certified document.
- **Sample barcode labels**: print accession labels (Code-128) at collection; scan-to-open on the bench worklist.
- **Rate limiting** for the remaining public lookups (report verification and invoice links are queries, so they rely on unguessable codes today; a Cloudflare rate-limiting rule in front of the Worker would add a cap).

### Laboratory quality
- **QC module**: control lots, Levey-Jennings charts, Westgard rules, block certification when QC fails.
- **Critical-value alerts**: phone or WhatsApp escalation to the requesting doctor when a result is outside critical limits, with acknowledgement logging.
- **Delta checks** against the patient's previous results; cumulative result trends on the patient profile.
- **Analyser interfacing** (ASTM/HL7) to import results directly.
- **Reagent and consumables inventory** with expiry and reorder alerts.
- **Turnaround-time (TAT) analytics** per test, department and clinic, with SLA breach alerts.

### Commercial
- **Clinic statements**: monthly statements and aging for post-paid partners, credit limits and auto-suspension.
- **NHIA e-claims integration**: submit claims and check eligibility through the NHIA / HMO APIs instead of recording decisions by hand.
- **Commission and rebate reports** per partner. Discount effectiveness analytics.
- **Test packages / wellness bundles** with their own pricing and online booking for patients, plus home sample collection scheduling.

### Hospital
- **Import** (from the reference design): bulk import of patients, enrolees and opening stock from CSV / Excel.
- **Voice device** (from the reference design): dictate consultation notes and ward rounds, transcribed into the visit.
- **Medication administration record (eMAR)** for ward nurses, with due / given / missed doses.
- **Theatre and maternity**: theatre booking and operation notes; antenatal booklet, partograph and delivery records.
- **Referral letters** and discharge summary PDFs; patient-facing visit summaries on the patient portal.
- **Pharmacy procurement**: suppliers, purchase orders and goods received notes feeding restock.

### Experience
- **Offline-tolerant front desk** for unreliable connectivity (the app is installable today; offline queuing of actions is not built).
- **Bulk referrals** (CSV upload) for large partners; clinic-side result acknowledgement.
- **Patient self-registration** from a clinic QR code, with consent capture.
- Multi-branch support (collection centres feeding a central lab) and multilingual patient messages.

### Compliance
- NDPA data-protection tooling: consent ledger, data-subject export and erasure workflow, retention policies.
- Fine-grained permissions (per action) on top of roles; immutable, exportable audit logs.
