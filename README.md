# ApplyzeM

**Find Better. Match Smarter. Apply Faster.**  
Everyone Deserves to Succeed.

ApplyzeM is a free-first career workspace MVP. It helps users review resume text, search public job-board feeds, save applications in a local tracker, and draft cover letters.

## Current features

- Responsive single-page website with a dark theme.
- Browser-side PDF and DOCX text extraction for resume review.
- Rule-based resume feedback and common-skill detection. This is not generative AI and is not a hiring prediction.
- Live public job discovery through Remote OK and Arbeitnow, with keyword/location/remote filters and links to the source listing. Availability and listing freshness depend on those third-party sources; listings are not endorsed or independently verified.
- Fictional sample roles remain available separately for demonstrating skill matching.
- Application tracker supports manually added applications, job URLs, notes, status updates and CSV export; data stays in browser localStorage on the current device.
- CSV export and editable cover-letter draft helper.
- Optional Express backend with a resume parsing endpoint and health/config endpoints.

## Account, AI and cloud integration

The production integration foundation now includes:
- Consent-based AI resume review through a Netlify serverless function. The OpenAI key stays server-side; extracted resume text is sent only after explicit consent and is not stored by ApplyzeM.
- Supabase email/password authentication and per-user cloud sync for profile, application tracker and job-alert settings.
- A Supabase SQL migration with Row Level Security policies scoped to `auth.uid()`.
- Improved job matching using skill aliases, target-role relevance and experience signals.
- Local JSON backup/restore remains available. Resume file contents and extracted resume text are excluded from cloud sync.

**Activation is required:** set `SUPABASE_URL`, `SUPABASE_ANON_KEY`, and `OPENAI_API_KEY` in Netlify environment variables; optionally set `OPENAI_MODEL`. Run `supabase/migrations/202612310001_initial.sql` in Supabase SQL Editor and configure Supabase Auth redirect URLs. See [DEPLOYMENT.md](DEPLOYMENT.md). Until configured, the UI reports integrations as unavailable rather than pretending they are active.

## Run locally

Requirements: Node.js 18 or later.

```bash
npm install
npm start
```

Open http://localhost:3000.

## API endpoints

- `GET /api/health` — service health.
- `GET /api/config` — reports whether AI and live job providers are configured (currently false).
- `POST /api/analyze-resume` — multipart form upload using field name `resume`; optional `preferredRole`. Supports PDF and DOCX up to 5 MB.
- `GET /api/jobs/search` — searches public Remote OK and Arbeitnow feeds, with optional `q`, `location` and `remote=true` query parameters. Netlify uses the `netlify/functions/jobs-search.mjs` function and rewrite in `netlify.toml`.

## Checks

Run `npm test` to execute API smoke tests for health, security headers, demo configuration, unavailable live jobs and upload validation. GitHub Actions runs the same test command on pushes and pull requests.

## Important limitations

- No account login, database, or cloud synchronization. The tracker is single-browser local storage.
- Resume analysis is rule-based, not AI-powered.
- Live public job feeds are provided on a best-effort basis; ApplyzeM does not verify employers, guarantee vacancies are open, or guarantee that every feed covers India. Always check the original listing.
- No automatic job application submission. Users must review and submit applications themselves.
- Before signing in, browser tracker data is local to the browser/device and is not encrypted by ApplyzeM. Cloud-synced profile and application data is protected by Supabase authentication and RLS, but users should still use a strong password.
- PDF/DOCX browser libraries load from a CDN, so browser-side resume extraction requires internet access.
- Public job sources may rate-limit, change their API, or be temporarily unavailable. The UI reports upstream errors rather than inventing listings.

Do not enter sensitive information you do not want stored in your browser. Verify all job details independently before applying.

## Deployment

Deploy the repository as a Node.js service with `npm install` and `npm start`. Configure the host to use its assigned `PORT`. Static hosting alone will serve the website but will not run the Express API. No secrets or paid API keys are required for the current demo functionality.
