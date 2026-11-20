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
  RECO_SARVAM_MODELS=glm5.3,glm5.3-flash,gemma4,deepseekv4.1-flash-1017,deepseekv4-pro \
  RECO_FREE_MONTHLY_INR=100 \
  RECO_UNLIMITED_EMAILS=you@example.com
supabase functions deploy reco-cloud
```

The function is then at `https://<project-ref>.supabase.co/functions/v1/reco-cloud/v1` and speaks the
OpenAI chat-completions format. Requests need the signed-in user's access token as the bearer.

## Sign-in rules (Dashboard)

- Authentication → Sign In / Providers → Email: on, "Confirm email" on. People sign in with a magic
  link, or set a password once and verify their email before it works.
- Authentication → Hooks → **Before User Created** → Postgres → `public.hook_before_user_created`.
  This refuses temporary and disposable email addresses for every kind of sign-up. Add domains any
  time: `insert into public.blocked_email_domains values ('example-temp.com');`
