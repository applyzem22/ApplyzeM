# ApplyzeM production setup

ApplyzeM supports Vercel and Netlify. The current project is deployed on Vercel; use the Vercel instructions below for that deployment.

## Vercel environment variables

In Vercel → Project → Settings → Environment Variables, add the following variables and select **Production** (also select Preview if preview deployments should use the integrations):

- `SUPABASE_URL`: Supabase project URL from Project Settings → API.
- `SUPABASE_ANON_KEY`: Supabase publishable/anon key. It is designed for browser use; database Row Level Security must remain enabled.
- `OPENAI_API_KEY`: not required for the free public resume-review flow. Only needed if the legacy paid AI endpoint is intentionally re-enabled.
- Optional `OPENAI_MODEL`: defaults to `gpt-4.1-mini`.

Do not commit secrets, put the OpenAI key in client-side code, or share it in chat. The Supabase publishable/anon key is not a service-role key.

After changing variables, trigger a fresh Production deployment. Environment-variable edits do not update an already-built deployment automatically.

## Supabase database and security

Run `supabase/migrations/202612310001_initial.sql` in Supabase SQL Editor. It creates `public.user_workspace`, enables RLS and restricts each row to the authenticated user's `auth.uid()`. Do not disable RLS or use a service-role key in the browser.

In Supabase → Authentication → URL Configuration:
1. Set Site URL to the canonical production URL (currently `https://applyze-m.vercel.app`).
2. Add that exact origin to Redirect URLs.
3. Add any Vercel preview origins that you intend to use for authentication testing.
4. Confirm Email provider and email/password sign-up are enabled. If Confirm email is enabled, complete the confirmation email before signing in.

## Endpoints

Vercel routes are provided by `api/` and `vercel.json`:

- `GET /api/app-config` — reports integration configuration and returns the Supabase publishable key to the browser.
- `GET /api/jobs/search?q=...` — public job feed search.
- `POST /api/ai-resume-analysis` — legacy paid AI endpoint; not used by the public resume-review interface.

Netlify equivalents are in `netlify/functions/`.

## Verification checklist

Run `npm test` and confirm the latest GitHub Actions workflow succeeds. Then test the deployed Production URL:

1. Open `/api/app-config`. Confirm valid JSON, `authAvailable: true`, and the expected Supabase project URL. Do not share screenshots containing keys.
2. Open the main site and create a test account. If email confirmation is enabled, confirm it.
3. Sign in, save a harmless test profile value, click Sync now, sign out, then sign in again and confirm the value returns.
4. Search live jobs. A clear upstream-unavailable message means the external feeds could not be reached; it must not be treated as a successful empty search.
5. Run AI resume review only with explicit consent and a non-sensitive test resume. Confirm a structured review returns.
6. Test navigation, forms and horizontal tab scrolling on a real mobile browser.

The automated GitHub suite is not a substitute for these external live tests. A Vercel deployment marked Ready confirms deployment completion, not successful Supabase authentication, OpenAI requests or third-party job-feed connectivity.

## Netlify setup

For a Netlify deployment, set the same environment variables in Site configuration → Environment variables and select the appropriate deploy contexts. Netlify uses `netlify/functions/` and `netlify.toml`. Trigger a new deploy after changing environment variables.

## Product boundaries

Resume files and extracted resume text are excluded from the Supabase workspace backup. AI review sends extracted text to OpenAI only after explicit user consent. Public job listings are not independently verified. ApplyzeM does not automatically submit applications to external job sites; users review and submit them themselves. Email/WhatsApp notifications remain postponed.
