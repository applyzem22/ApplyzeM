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

The pricing page currently describes Free (1 eligible Auto-Apply opportunity/day), Premium (₹149/month; 3/day) and Gold Premium (₹299/month; eligible jobs subject to fair use). Paid checkout is not active. A plan button must never unlock paid capacity based only on a browser/local-storage value or a client-supplied payment screenshot/reference.

The subscription schema foundation is in `supabase/migrations/202701020001_subscriptions.sql`. It stores one current entitlement per authenticated user, keeps payment-event IDs for idempotent webhook processing, and allows authenticated clients to read only their own subscription. Client-side insert/update/delete is revoked; trusted server-side payment verification must use a server-only Supabase service-role credential. The same migration adds a UTC daily usage ledger and an atomic `consume_auto_apply_quota` database function (Free 1/day, Premium 3/day, Full Premium without a fixed daily cap). The server endpoint `POST /api/auto-apply-quota` verifies the Supabase bearer token against Auth and derives the user ID from that verified identity; it never accepts a client-supplied user ID. It fails closed with HTTP 503 unless `SUPABASE_SERVICE_ROLE_KEY` is configured server-side.

A payment provider has not yet been configured. Before enabling checkout, select and configure a provider, add server-only credentials, implement signed webhook verification and idempotent activation/cancellation/refund handling, enforce quotas on the server using authenticated user identity, and test successful, failed, duplicate, delayed and refunded payments. Until those steps are complete, paid plans must remain locked and the UI must say checkout is unavailable.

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

Run `npm test`. GitHub Actions runs the same test suite on pushes and pull requests. These automated checks cover local API behavior, markup, browser-script syntax, security-related constraints and core feature wiring. They do **not** constitute a real mobile-browser test or prove that external Vercel, Supabase, OpenAI or job-feed services are reachable.

## Important limitations

- Public job feeds can rate-limit, change their APIs or be temporarily unavailable; ApplyzeM does not guarantee listing freshness, employer legitimacy, country eligibility or that a vacancy remains open.
- Job matching is a heuristic, not a hiring prediction. Incomplete job descriptions can make scores unreliable.
- The guided queue can prepare multiple applications, but it cannot universally auto-fill or submit third-party employer forms. Users must review and submit on each employer site; login, CAPTCHA and employer-specific questions may require manual action.
- Before signing in, profile and tracker data remain in the current browser's local storage. Cloud sync requires a working Supabase configuration and the SQL migration.
- PDF/DOCX extraction libraries load from a CDN and require internet access.

Verify all job details independently before applying.
