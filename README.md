# GBridge Diagnostic Centers — Laboratory Management System

Referral-first LIMS and electronic reporting for GBridge Diagnostic Centers: partner-clinic referrals, manual referrals from non-partner facilities, walk-in patients, flexible partner discounts, invoicing and payments, professionally certified reports delivered to the clinic dashboard, the patient's WhatsApp and email, and as a verifiable PDF.

**Stack:** SvelteKit 3 (Svelte 5 runes) · Convex (database, functions, scheduler, HTTP actions) · Tailwind CSS 4 · Cloudflare Workers (adapter-cloudflare) · jsPDF · Resend (email) · WhatsApp Cloud API · Paystack.

---

## Quick start (local)

```bash
npm install
npx convex dev          # terminal 1 — local Convex backend, writes .env.local
npm run dev             # terminal 2 — http://localhost:5173
```

Then open `http://localhost:5173/setup` and either:

- **Production start** — create the owner (super administrator) account and the default test catalog, or
- **Load demo data** — 3 partner clinics with discount rules, 1 pending application, 8 patients, 10 requests at every stage, and one account per role.

Demo accounts (local demo data only — never use in production). The sign-in page lists them in development mode:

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

Without provider keys, emails and WhatsApp messages are recorded as **simulated** in the Message Outbox, and payments run in **sandbox mode** (no card is charged). Everything else works end to end.

### Useful scripts

| Script | What it does |
| --- | --- |
| `npm run dev` | SvelteKit dev server |
| `npm run dev:convex` | Convex dev backend + function watcher |
| `npm run check` | Type-check every Svelte and TS file |
| `npm run build` | Production build (Cloudflare Worker + static assets) |
| `npm run deploy:convex` | Deploy Convex functions to your production deployment |

---

## Portals and navigation

| Portal | Path | Who | Highlights |
| --- | --- | --- | --- |
| Public site | `/` | Everyone | Landing page with hamburger sidebar navigation, test catalog & prices (`/tests`), partner application (`/partner`), report verification (`/verify`, `/r/{code}`), invoice payment links (`/pay/{token}`) |
| Lab | `/lab` | Lab staff | KPI dashboard, all requests, new request, walk-in desk (vitals + complaints + diagnosis), bench worklist & certification queue, patients, partner clinics (onboard, review applications, users, practitioners, discounts), billing & payments, test catalog editor, message outbox |
| Admin console | `/admin` | Super admin, lab manager | Users & roles, password resets, audit trail, lab profile/billing/delivery settings, integration status |
| Clinic | `/clinic` | Partner clinic users | Referral dashboard, refer a patient, patients, certified results, doctors & nurses, partner discounts (read-only), invoices, clinic profile & team |
| Patient | `/patient` | Patients | Health dashboard, test progress, certified reports + PDF, invoices with in-app payment, profile |

Every portal shares the same shell: collapsible gradient sidebar, mobile drawer, live badges, notification bell and account menu. Sign-in redirects each role to its own portal. First sign-in with a temporary password forces a password change.

## Account security

- **Self-service password reset** — "Forgot password?" on the sign-in page emails a single-use link (`/reset-password/{token}`) valid for 30 minutes. Only a SHA-256 hash of the token is stored; requesting a new link cancels older ones; at most 3 links per account per hour; the response never reveals whether an email is registered. A reset signs the account out everywhere and sends a security notice. In development (no `RESEND_API_KEY`) read the link with `npx convex data messages --limit 3`.
- **Two-step sign-in (TOTP)** — any user can turn it on from *My account*: scan a QR code with Google/Microsoft Authenticator, 1Password, Authy etc., confirm a code, and save 10 single-use recovery codes (stored hashed). Sign-in then asks for a 6-digit code or a recovery code; 5 wrong codes cancel the attempt; a code can't be reused. Super admins can reset another user's 2FA from *Users & roles* (lost phone); every change is audited and emailed to the owner.
- **Password policy** — at least 8 characters with letters and numbers, checked on the server.
- **Outbox redaction** — messages that carry temporary passwords or reset links show as hidden in the Message Outbox, and their content is removed from the database once a real provider delivers them.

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

## Unique IDs

Clinics `GBC-00001` · Patients `GBP-2026-000001` · Requests `LAB-ORD-YYYYMMDD-XXXX` · Invoices `INV-2026-000001` · Reports `RPT-YYYYMMDD-00001` + a 10-character verification code.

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
    http.ts               Paystack webhook (HMAC-SHA512 verified)
  lib/
    components/ui         Design-system primitives (Modal, StatCard, Tabs, charts …)
    components/domain     Feature components (OrderForm, OrderDetail, ResultEntry, ReportView, ClinicForm, DiscountManager …)
    components/layout     AppShell and Logo
    utils/pdf.ts          Report and invoice PDFs (letterhead, tables, QR verification)
    nav.ts                Navigation for every portal
  routes/                 Public pages + /lab, /admin, /clinic, /patient route trees
  env.ts                  SvelteKit 3 explicit environment variables (PUBLIC_CONVEX_URL)
```

**Security model.** Passwords are PBKDF2-hashed; reset tokens, login challenges and recovery codes are stored only as SHA-256 hashes. Every Convex function takes the session token and enforces role and tenancy server-side. Clinic users only see their own clinic's patients, requests and invoices. Patients only see their own records. Results are hidden from clinics and patients until certified. Sessions expire after 7 days and are revoked on suspension. Every state change is written to the audit trail.

## Going to production

1. **Convex:** create a project (`npx convex login`, then `npx convex deploy`). Set the backend environment variables:
   ```bash
   npx convex env set SITE_URL https://your-domain
   npx convex env set RESEND_API_KEY re_xxx
   npx convex env set EMAIL_FROM "GBridge Diagnostics <results@your-domain>"
   npx convex env set WHATSAPP_TOKEN xxx
   npx convex env set WHATSAPP_PHONE_NUMBER_ID xxx
   npx convex env set PAYSTACK_SECRET_KEY sk_live_xxx
   ```
   Point the Paystack webhook to `https://<deployment>.convex.site/paystack/webhook`.
2. **Cloudflare:** set `PUBLIC_CONVEX_URL` to the production Convex URL in the build environment, then `npm run build`. The adapter writes the Worker and static assets to `.cloudflare/output/` for Cloudflare's deployment tooling (or connect the repository to Cloudflare Workers Builds). Deployment has not been tested from this repository yet.
3. Sign in at `/setup` on the production URL to create the owner account. Do not load demo data in production.
4. WhatsApp: business-initiated messages need **approved message templates** in Meta Business Manager. The dispatcher currently sends text messages, which Meta only delivers inside a 24-hour customer-service window (see roadmap).

---

## Follow-up roadmap (brainstorm)

### Next up (high value, low effort)
- **Require 2FA** for certifier and admin roles (an organisation setting), and failed-password lockout per account.
- **WhatsApp templates**: switch the dispatcher to approved templates (`results_ready`, `invoice_issued`, `payment_received`) and attach the PDF as a document message.
- **Store PDFs** in Convex file storage or Cloudflare R2 at certification, so email and WhatsApp carry a signed link to the exact certified document.
- **Sample barcode labels**: print accession labels (Code-128) at collection; scan-to-open on the bench worklist.
- **Rate limiting** on sign-in, partner application and public verification endpoints.
- **SSR/prerender the public site** for SEO (the app is currently client-rendered).

### Laboratory quality
- **QC module**: control lots, Levey-Jennings charts, Westgard rules, block certification when QC fails.
- **Critical-value alerts**: phone or WhatsApp escalation to the requesting doctor when a result is outside critical limits, with acknowledgement logging.
- **Delta checks** against the patient's previous results; cumulative result trends on the patient profile.
- **Analyser interfacing** (ASTM/HL7) to import results directly.
- **Reagent and consumables inventory** with expiry and reorder alerts.
- **Turnaround-time (TAT) analytics** per test, department and clinic, with SLA breach alerts.

### Commercial
- **Clinic statements**: monthly statements and aging for post-paid partners, credit limits and auto-suspension.
- **HMO / insurance billing**: payer, authorisation codes, claim export.
- **Commission and rebate reports** per partner. Discount effectiveness analytics.
- **Test packages / wellness bundles** with their own pricing and online booking for patients, plus home sample collection scheduling.

### Experience
- **Offline-tolerant front desk** (PWA) for unreliable connectivity.
- **Bulk referrals** (CSV upload) for large partners; clinic-side result acknowledgement.
- **Patient self-registration** from a clinic QR code, with consent capture.
- Multi-branch support (collection centres feeding a central lab) and multilingual patient messages.

### Compliance
- NDPA data-protection tooling: consent ledger, data-subject export and erasure workflow, retention policies.
- Fine-grained permissions (per action) on top of roles; immutable, exportable audit logs.
