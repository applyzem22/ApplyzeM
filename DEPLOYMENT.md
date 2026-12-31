# ApplyzeM production integration setup

## Required environment variables
Configure these in Netlify site settings (never commit them):
- `SUPABASE_URL`: Project URL from Supabase Project Settings → API.
- `SUPABASE_ANON_KEY`: publishable/anon key from Supabase API keys. This is a browser key; database RLS is mandatory.
- `OPENAI_API_KEY`: server-side OpenAI API key. Never expose it in browser code.
- Optional `OPENAI_MODEL`: defaults to `gpt-4.1-mini`.

## Supabase database
Run `supabase/migrations/202612310001_initial.sql` in Supabase SQL Editor. It creates a single per-user workspace row and restrictive RLS policies. The client never receives a service-role key.

## Authentication and cloud sync
The browser uses Supabase Auth email/password. Configure allowed redirect URLs in Supabase Auth URL Configuration to include the production site and its preview URL. Enable email confirmations if desired. Profile, application tracker and alert settings are synced; resume file contents are not stored in Supabase. Local browser storage remains as a local cache.

## AI resume analysis
The AI endpoint is `/.netlify/functions/ai-resume-analysis`. It accepts extracted text only after the user explicitly consents in the UI. Text is sent to OpenAI for the request and is not written to database or logs. Configure a privacy notice and consent before enabling for public users. The endpoint caps text at 24,000 characters; production deployments should add provider-side usage limits and abuse monitoring.

## Deploy
Netlify publishes the static site and serverless functions. Add environment variables, run the SQL migration, set Supabase Auth redirect URLs, and redeploy. Email/WhatsApp notifications and automated submission to third-party job sites are intentionally not included. External applications remain user-approved and user-submitted.

## Verification
Run `npm test`. CI runs the same suite on pull requests. This integration is not live until the external environment variables and SQL migration are configured.
