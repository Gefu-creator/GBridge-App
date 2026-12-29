# Improvement roadmap

_Prioritised from this audit. "Manual" items need the owner's accounts or real-world details and cannot be done in code._

## Manual steps for the owner

1. **Deploy** this work: Convex first (schema adds tables and indexes), then the website (`npm run deploy:web`). Refresh once after deploying.
2. **VAPID keys** for device alerts while the app is closed: `npm run vapid`, then `npx convex env set` for `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT`.
3. **Real lab details** (address, phone, opening hours, accreditation numbers) in Admin → Settings and `src/lib/seo/site.ts`; they are intentionally not invented.
4. **Custom domain**, then submit the sitemap to Google Search Console and Bing Webmaster Tools. A custom domain also switches on edge caching of the public pages.
5. **Cloudflare rate-limiting rule** for `/r/*` and `/pay/*`.
6. Replace placeholder bank details; add Resend, WhatsApp and Paystack keys; delete the Convex deploy key pasted in chat earlier.

## Next engineering steps

| Priority | Item | Why |
| --- | --- | --- |
| High | Hide the patient's phone number on the public `/r/{code}` view | Data minimisation on a link that can be shared |
| High | WhatsApp approved templates | Business-initiated WhatsApp messages need them |
| Medium | Adopt `@convex-dev/rate-limiter` when a second public limit is needed | Token buckets, sharding, less custom code |
| Medium | Invoice chasing as a durable workflow (`@convex-dev/workflow`: remind at 3 and 7 days) | Needs waits between steps |
| Medium | Device-alert preferences per notification kind | Let users mute categories |
| Medium | Offline queue for the front desk | Unreliable connectivity |
| Low | Per-test public pages (`/tests/{code}`) with their own structured data | More search entry points |
| Medium | Live lifetime figures with `@convex-dev/aggregate` | Only if volume passes ~50k requests or live revenue is needed (see performance-and-cost.md) |
| Low | Paginated request and patient lists | Lists are capped at 300 today |
| Low | Admin view of `ai_crawl` logs (Workers Analytics) | Measure answer-engine visibility |
