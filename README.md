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
- Browser tracker data is local to the browser/device and is not encrypted by ApplyzeM.
- PDF/DOCX browser libraries load from a CDN, so browser-side resume extraction requires internet access.
- Public job sources may rate-limit, change their API, or be temporarily unavailable. The UI reports upstream errors rather than inventing listings.

Do not enter sensitive information you do not want stored in your browser. Verify all job details independently before applying.

## Deployment

Deploy the repository as a Node.js service with `npm install` and `npm start`. Configure the host to use its assigned `PORT`. Static hosting alone will serve the website but will not run the Express API. No secrets or paid API keys are required for the current demo functionality.

## Email and WhatsApp job alerts

The Netlify deployment includes an opt-in subscription endpoint and a scheduled job-alert function. The scheduler checks public Remote OK and Arbeitnow feeds every 30 minutes. Delivery requires provider credentials configured as Netlify environment variables:

- `RESEND_API_KEY` — Resend API key.
- `RESEND_FROM_EMAIL` — verified sender address in Resend.
- `META_WA_ACCESS_TOKEN` — Meta WhatsApp Cloud API access token.
- `META_WA_PHONE_NUMBER_ID` — Meta WhatsApp business phone-number ID.
- `META_WA_TEMPLATE_NAME` — approved WhatsApp message template name. The template must contain three body text placeholders for job title, company and application URL.
- `META_WA_TEMPLATE_LANGUAGE` — optional template language code (defaults to `en`).
- `META_GRAPH_VERSION` — optional Graph API version (defaults to `v22.0`).

The subscription endpoint stores opt-in channel preferences in Netlify Blobs. Users can stop delivery from the Job Alerts tab on the same browser. Email and WhatsApp are sent only for channels the user explicitly enables. WhatsApp business-initiated messages require a Meta-approved template and are subject to Meta's current pricing, policy and recipient opt-in requirements. Configure secrets in Netlify site environment variables; never commit credentials or paste them into public code.

The scheduled function cannot send messages until the Netlify environment variables, Netlify Blobs storage and provider accounts are configured. The website UI alone does not configure provider accounts or verify email/phone ownership.
