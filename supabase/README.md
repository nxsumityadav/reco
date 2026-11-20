# Reco Cloud on Supabase

What runs here: the database (with row-level security) and the `reco-cloud` Edge Function, which
holds Reco's own AI key and gives each signed-in person a daily ₹ allowance on it.

## One-time setup

```bash
brew install supabase/tap/supabase
supabase login
supabase link --project-ref <your-project-ref>
supabase db push                      # tables, cloud_usage, and the temporary-email block
```

## Keys (Supabase secrets, never in the app)

Fill `supabase/.env.secrets` (git-ignored) and load it with `supabase secrets set --env-file supabase/.env.secrets`.

```bash
supabase secrets set \
  RECO_SARVAM_API_KEY=... \
  RECO_SARVAM_MODELS=glm5.3-flash \
  RECO_FREE_MONTHLY_INR=100 \
  RECO_UNLIMITED_EMAILS=you@example.com
supabase functions deploy reco-cloud
```

The function is then at `https://<project-ref>.supabase.co/functions/v1/reco-cloud/v1` and speaks the
OpenAI chat-completions format. Requests need the signed-in user's access token as the bearer.

## Reco 24/7 (cases keep moving while the Mac is off)

The Mac's runner syncs every case to the `cloud_*` tables (migration `20261124000000_cloud_cases.sql`)
and beats a heartbeat each minute. When the heartbeat is older than 10 minutes, the Trigger.dev task
in `apps/cloud` picks up due cases, runs the same agent, and writes the results back. See
`apps/cloud/README.md`.

```bash
supabase db push                       # adds the cloud_* tables and RPCs
# A long random string shared by reco-cloud and the Trigger.dev worker (openssl rand -hex 32):
supabase secrets set RECO_CLOUD_RUNNER_SECRET=... RECO_COMPOSIO_API_KEY=...
# Both functions check the caller themselves (the worker's secret isn't a Supabase JWT):
supabase functions deploy reco-cloud --no-verify-jwt
supabase functions deploy reco-composio --no-verify-jwt
```

`reco-composio` is Reco's own Composio account for signed-in people (Reco Cloud keys): the Mac
connects Gmail, Reddit, LinkedIn through it under the person's Supabase user id, which is the same
identity the worker uses, so the Gmail connected on the Mac is the one read while it's off.

## Sign-in rules (Dashboard)

- Authentication → Sign In / Providers → Email: on, "Confirm email" on. People sign in with a magic
  link, or set a password once and verify their email before it works.
- Authentication → Hooks → **Before User Created** → Postgres → `public.hook_before_user_created`.
  This refuses temporary and disposable email addresses for every kind of sign-up. Add domains any
  time: `insert into public.blocked_email_domains values ('example-temp.com');`
