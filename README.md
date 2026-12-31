# ApplyzeM

**Find Better. Match Smarter. Apply Faster.**  
Everyone Deserves to Succeed.

ApplyzeM is a free-first career workspace MVP. It helps a user review resume text, explore clearly labelled sample roles, save sample opportunities in a local tracker, and draft a cover letter.

## Current features

- Responsive single-page website with a dark theme.
- Browser-side PDF and DOCX text extraction for resume review.
- Rule-based resume feedback and common-skill detection. This is not generative AI and is not a hiring prediction.
- Sample job explorer with demo skill-overlap percentages. Sample roles are fictional, not verified vacancies.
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
- `GET /api/jobs/search` — returns 503 while no live job provider is configured.

## Checks

Run `npm test` to execute API smoke tests for health, security headers, demo configuration, unavailable live jobs and upload validation. GitHub Actions runs the same test command on pushes and pull requests.

## Important limitations

- No account login, database, or cloud synchronization. The tracker is single-browser local storage.
- Resume analysis is rule-based, not AI-powered.
- Job listings are sample/demo roles only; no live vacancy feed or employer verification is available.
- No automatic job application submission. Users must review and submit applications themselves.
- Browser tracker data is local to the browser/device and is not encrypted by ApplyzeM.
- PDF/DOCX browser libraries load from a CDN, so browser-side resume extraction requires internet access.

Do not enter sensitive information you do not want stored in your browser. Verify all job details independently before applying.

## Deployment

Deploy the repository as a Node.js service with `npm install` and `npm start`. Configure the host to use its assigned `PORT`. Static hosting alone will serve the website but will not run the Express API. No secrets or paid API keys are required for the current demo functionality.
