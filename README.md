# ApplyzeM

**Find Better. Match Smarter. Apply Faster.**  
Everyone Deserves to Succeed.

ApplyzeM is a free-first career workspace MVP for resume review, public job discovery and application tracking.

## Current features

- Responsive, dark-theme single-page workspace.
- Browser-side PDF/DOCX resume text extraction.
- Local rule-based resume feedback and skill detection; this is not generative AI or a hiring prediction.
- Free local rule-based resume review; no paid AI API or provider key is required for the public resume-review flow.
- Live public job discovery in Auto-Apply through Remote OK, Arbeitnow, Himalayas and Jobicy; the general Job Explorer search endpoint currently uses Remote OK and Arbeitnow. Results depend on third-party feeds and must be checked at the original listing.
- Separate fictional sample roles for demonstrating resume/job matching.
- Profile, application tracker and saved job-alert settings in browser storage.
- Optional Supabase email/password authentication and per-user cloud sync for profile, tracker and saved alert settings. Resume files and extracted resume text are excluded.
- JSON backup/restore, CSV tracker export and cover-letter drafting helper.
- Resume-based Auto-Apply queue: ranks live public listings using role relevance, job-described skills, and location. Candidate skills not requested or mentioned by a job are not counted as missing. The queue includes listings above a configurable 70–85% match threshold (75% default), with a guided application workflow and tracker updates after user confirmation. Employer-site forms still require user review and submission; the app does not bypass logins, CAPTCHAs or employer controls.

## Deployment platforms

The repository supports both Vercel and Netlify.

### Vercel (current project)

Vercel uses the native API route adapters in `api/` and the route rewrites in `vercel.json`. Configure these project environment variables for **Production** (and Preview if desired):

- `SUPABASE_URL` — Supabase project URL.
- `SUPABASE_ANON_KEY` — Supabase publishable/anon key. This is intended for browser use; Row Level Security is mandatory.
- `OPENAI_API_KEY` — not required for the free public resume-review flow. The legacy optional AI endpoint remains unavailable unless a server-side key and paid API billing are configured.
- Optional `OPENAI_MODEL` — only used by the legacy AI endpoint when configured.

After changing environment variables, create a new Production deployment (push a commit to `main` or redeploy the latest deployment if Vercel permits it). The account configuration endpoint is `/api/app-config`; the job search endpoint is `/api/jobs/search`. The paid AI endpoint is not used by the public resume-review interface.

### Netlify

Netlify uses `netlify/functions/` and `netlify.toml`. Set the same environment variables for the relevant deploy contexts and redeploy.

## Supabase activation

Run `supabase/migrations/202612310001_initial.sql` in the Supabase SQL Editor. It creates `public.user_workspace` with per-user Row Level Security policies. In Supabase → Authentication → URL Configuration, set the deployed site as the Site URL and add the production and preview origins to Redirect URLs. Enable email/password sign-up and decide whether email confirmation is required.

The app-config response only confirms that environment variables are present; it does not prove that Supabase Auth, database access or cloud sync is reachable. Test sign-up, email confirmation (if enabled), sign-in, sync, sign-out and sign-in again in the deployed browser.

## AI review and privacy

The AI endpoint accepts extracted resume text only after the user explicitly consents. The OpenAI key remains server-side. Resume text is sent to OpenAI for the requested review and is not stored in the ApplyzeM workspace database. Do not upload information you do not want processed by the AI provider. Configure provider usage limits and monitoring before opening the feature to a broad public audience.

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
- The sample job explorer contains fictional roles, not verified vacancies.
- Job matching is a heuristic, not a hiring prediction.
- Match scores are keyword-based estimates, not hiring predictions. The skills denominator is based on recognised requirements found in each listing, so unrelated candidate skills are ignored; incomplete job descriptions can still make scores unreliable. The guided queue can prepare multiple applications, but it cannot universally auto-fill or submit third-party employer forms. Users must review and submit on each employer site; login, CAPTCHA and employer-specific questions may require manual action.
- Before signing in, profile and tracker data remain in the current browser's local storage. Cloud sync requires a working Supabase configuration and the SQL migration.
- PDF/DOCX extraction libraries load from a CDN and require internet access.
- Email/WhatsApp notifications are not included.

Verify all job details independently before applying.
