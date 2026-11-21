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

The Mac's runner syncs every case to the `cloud_*` tables and beats a heartbeat each minute. When
the heartbeat is older than 10 minutes, the worker in `apps/cloud` (on Vercel, woken by pg_cron) picks up due cases,
runs the same agent, and writes the results back. See `apps/cloud/README.md`.

1. SQL editor: paste and run, in order, `migrations/20261124000000_cloud_cases.sql` (tables),
   `20261124000001_cloud_sync.sql` (heartbeat, push, pull), `20261124000002_cloud_worker.sql`
   (due, claim, finish).
2. Edge Functions → Secrets: add `RECO_CLOUD_RUNNER_SECRET`, a long random string
   (`openssl rand -hex 32`) that only reco-cloud and the Trigger.dev worker know.
3. Edge Functions → reco-cloud: paste the new `functions/reco-cloud/index.ts` and deploy, with
   "Verify JWT" **off** (the worker's secret isn't a Supabase JWT; the function checks every caller
   itself, as before for people).

4. Once the Vercel worker is up (`apps/cloud/README.md`): add the Vault secrets
   `reco_cloud_tick_url` and `reco_cloud_runner_secret`, then run
   `20261124000003_cloud_schedule.sql` (pg_cron wakes the worker every 5 minutes, only when a
   case is due).

5. Telegram and mail while the Mac is off: run `20261125000000_cloud_telegram.sql`; create the
   `reco-telegram` function (paste `functions/reco-telegram/index.ts`, Verify JWT **off**); add the
   secret `RECO_CLOUD_WORKER_URL` = `https://reco-cloud.vercel.app`. The app registers the person's
   bot with it on next sign-in (the token goes to Vault).

The worker reaches Gmail with Reco's Composio key directly, with the person's Supabase user id as
the Composio user id: the same identity reco-connect pins on the Mac, so the Gmail connected in the
app is the one read while the Mac is off.

## Sign-in rules (Dashboard)

- Authentication → Sign In / Providers → Email: on, "Confirm email" on. People sign in with a magic
  link, or set a password once and verify their email before it works.
- Authentication → Hooks → **Before User Created** → Postgres → `public.hook_before_user_created`.
  This refuses temporary and disposable email addresses for every kind of sign-up. Add domains any
  time: `insert into public.blocked_email_domains values ('example-temp.com');`
