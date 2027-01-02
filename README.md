# ApplyzeM

**Find Better. Match Smarter. Apply Faster.**  
Everyone Deserves to Succeed.

ApplyzeM is a free-first career workspace MVP for resume review, public job discovery and application tracking.

## Current features

- Responsive, dark-theme single-page workspace.
- Browser-side PDF/DOCX resume text extraction.
- Local rule-based resume feedback and skill detection; this is not generative AI or a hiring prediction.
- Live public job discovery through supported public feeds. Results depend on third-party feeds and must be checked at the original listing.
- Profile, application tracker, saved jobs and saved job-alert settings in browser storage.
- Optional Supabase email/password authentication and per-user cloud sync for profile, tracker and saved alert settings. Resume files and extracted resume text are excluded.
- JSON backup/restore, CSV tracker export and cover-letter drafting helper.
- Resume-based Auto-Apply queue: ranks live public listings using role relevance, job-described skills and location. Candidate skills not requested or mentioned by a job are not counted as missing. The queue includes listings above a configurable 70–85% match threshold (75% default), with a guided application workflow and tracker updates after user confirmation.
- Auto-Apply is permission-based. Employer-site forms still require user review and submission; the app does not bypass logins, CAPTCHAs or employer controls.

## Deployment: Vercel only

ApplyzeM's active hosting target is **Vercel**. Do not deploy this project to another hosting provider. Vercel uses the API route adapters in `api/` and route rewrites in `vercel.json`.

Configure these Vercel project environment variables for Production (and Preview if desired):

- `SUPABASE_URL` — Supabase project URL.
- `SUPABASE_ANON_KEY` — Supabase publishable/anon key. This is intended for browser use; Row Level Security is mandatory.
- `OPENAI_API_KEY` — optional, server-side only; not required for the free public resume-review flow.
- Optional `OPENAI_MODEL` — only used by the optional AI endpoint when configured.

The account configuration endpoint is `/api/app-config`; the job search endpoint is `/api/jobs/search`. Automated checks do not prove external service reachability.

## Supabase activation

Run `supabase/migrations/202612310001_initial.sql` in the Supabase SQL Editor. It creates `public.user_workspace` with per-user Row Level Security policies. In Supabase → Authentication → URL Configuration, set the deployed site as the Site URL and add the production origin to Redirect URLs. Enable email/password sign-up and decide whether email confirmation is required.

The app-config response only confirms whether environment variables are present; it does not prove that Supabase Auth, database access or cloud sync is reachable. Test sign-up, email confirmation (if enabled), sign-in, sync, sign-out and sign-in again after configuration.

## Subscriptions and payments

The pricing page describes Free (1 eligible Auto-Apply opportunity/day), Premium (₹149/month; 3/day) and Full Premium (₹299/month; eligible jobs subject to fair use). Paid checkout is implemented behind server-side configuration and remains locked until the required Supabase migrations and Razorpay Test Mode configuration are completed. A plan button must never unlock paid capacity based only on a browser/local-storage value or a client-supplied payment screenshot/reference.

Apply these migrations in order after the initial workspace migration:
1. `supabase/migrations/202701020001_subscriptions.sql`
2. `supabase/migrations/202701020002_razorpay_subscriptions.sql`
3. `supabase/migrations/202701020003_razorpay_refunds.sql`
4. `supabase/migrations/202701020004_razorpay_disputes.sql`
5. `supabase/migrations/202701020005_guard_stale_subscription_webhooks.sql`

Authenticated users can read only their own entitlement; client-side entitlement writes are revoked. The UTC quota ledger and atomic `consume_auto_apply_quota` function enforce Free 1/day, Premium 3/day and Full Premium without a fixed daily cap.

Razorpay recurring checkout uses `POST /api/razorpay-subscription`, `POST /api/razorpay-verify`, `POST /api/razorpay-cancel-subscription`, `GET /api/subscription-status` and `POST /api/razorpay-webhook`. Active subscriptions can be cancelled at the end of the current billing period; the backend prevents duplicate active subscriptions and reuses an unfinished created checkout rather than creating another charge. Checkout requires a verified Supabase session. The server checks that configured Razorpay plan IDs are exactly ₹149/month and ₹299/month in INR before creating a subscription. The Razorpay Key Secret and webhook secret remain server-only. The webhook validates HMAC against the unmodified raw request body, fetches authoritative subscription/payment state from Razorpay, and commits events through idempotent database RPCs. Paid entitlements are activated only by verified active subscription events; browser checkout callbacks alone never grant paid access.

Full refunds revoke the matching paid entitlement. Partial refunds are recorded without automatically cancelling the subscription. Refund events are idempotent, and provider/API/database failures return retryable errors rather than silently acknowledging the event. Dispute webhooks are fetched from Razorpay before processing and stored idempotently. Open, under-review and action-required disputes pause paid Auto-Apply capacity; a won dispute restores it only when the authoritative subscription is still active; a lost dispute revokes it. A closed dispute remains paused for manual review. Apply the fourth and fifth migrations to enable dispute handling and prevent delayed events from older checkouts overwriting a newer account subscription. Dispute evidence, contest and accept actions remain manual in the Razorpay Dashboard; ApplyzeM does not submit evidence or accept chargebacks automatically. Razorpay's Test Mode does not emit every dispute event: use the provider's documented Test Mode scenarios for `payment.dispute.under_review` and `payment.dispute.lost`, and do not expect live-only dispute events to fire in Test Mode.

Configure these server-side environment variables in the hosting project: `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`, `RAZORPAY_PLAN_PREMIUM_ID` and `RAZORPAY_PLAN_FULL_ID`. Create Razorpay monthly INR plans with amounts 14900 and 29900 paise, respectively, and set their IDs. Configure the Razorpay webhook URL as `/api/razorpay-webhook` and subscribe to `subscription.activated`, `subscription.charged`, `subscription.resumed`, `subscription.pending`, `subscription.halted`, `subscription.paused`, `subscription.cancelled`, `subscription.completed`, `payment.refunded`, `payment.dispute.created`, `payment.dispute.under_review`, `payment.dispute.action_required`, `payment.dispute.won`, `payment.dispute.lost` and `payment.dispute.closed`. Use Razorpay Test Mode first; do not use live keys until checkout, webhook retries, duplicate events, payment failures, cancellation and refund flows are validated.

## Job alerts

Browser notifications and checks while the site is open are distinct from background delivery. Email and WhatsApp delivery are **not live** until Vercel-compatible server endpoints, durable subscription storage, scheduled execution, provider credentials and consent/verification flows are implemented and tested. A legacy hosting-specific branch must not be merged or deployed as-is.

## AI review and privacy

The optional AI endpoint accepts extracted resume text only after the user explicitly consents. The OpenAI key remains server-side. Resume text is sent to OpenAI for the requested review and is not stored in the ApplyzeM workspace database. Configure provider usage limits and monitoring before opening the feature to a broad public audience.

## Run locally

Requirements: Node.js 20 or later.

```bash
npm install
npm start
```

Open http://localhost:3000.

## Checks

Run `npm test`. Subscription coverage includes authenticated quota reservation, account isolation, duplicate-checkout protection, cancellation, refunds, disputes and migration invariants. GitHub Actions runs the same test suite on pushes and pull requests. These automated checks cover local API behavior, markup, browser-script syntax, security-related constraints and core feature wiring. They do **not** constitute a real mobile-browser test or prove that external Vercel, Supabase, Razorpay, OpenAI or job-feed services are reachable.

## Important limitations

- Public job feeds can rate-limit, change their APIs or be temporarily unavailable; ApplyzeM does not guarantee listing freshness, employer legitimacy, country eligibility or that a vacancy remains open.
- Job matching is a heuristic, not a hiring prediction. Incomplete job descriptions can make scores unreliable.
- The guided queue can prepare multiple applications, but it cannot universally auto-fill or submit third-party employer forms. Users must review and submit on each employer site; login, CAPTCHA and employer-specific questions may require manual action.
- Before signing in, profile and tracker data remain in the current browser's local storage. Cloud sync requires a working Supabase configuration and the SQL migration.
- PDF/DOCX extraction libraries load from a CDN and require internet access.

Verify all job details independently before applying.
