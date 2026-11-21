# Reco 24/7: cases keep moving while the Mac is off

```
Mac on   runner chases with the Mac's Chrome, pushes every change, heartbeat each minute
Mac off  Supabase pg_cron (every 5 min) → anything due whose Mac is quiet > 10 min?
         → POST /api/tick on Vercel → claims (leases) due cases → one /api/case per case
         → same Runner + agent: Reco Cloud model (reco-cloud function), Reco's Composio key with
           user_id = the person's Supabase id (the identity reco-connect pins on the Mac), TinyFish
         → results written back, lease released
Mac on   runner pulls first, shows approvals, carries on
```

Telegram and brand mail while the Mac is off:

```
Telegram  bot's webhook = reco-telegram (Supabase) → queued in cloud_telegram_updates
          Mac on:  the Mac reads the queue every 3 s, same TelegramBridge as before
          Mac off: reco-telegram wakes POST /api/session → the bridge runs in the cloud
                   (files wait for the Mac; the person is told so)
Mail      pg_cron tick → /api/session for people whose Mac is off with open cases →
          Runner.watchMail (no AI) → a brand's new email wakes its case
Sending   each side sends only the rows it made; rows pulled from the other side are marked sent
```

The logic is in `apps/runner/src/cloud/` (tested with `pnpm --filter @reco/runner test`); this folder
only wires it to a host. Two hosts are ready:

- **Vercel (free plan), in use.** `src/vercel.ts`, built by `scripts/build-vercel.mjs` with the Build
  Output API (`vercel.json`). One check gets up to 4 of the function's 5 minutes. Websites open in a
  **Steel** session (`RECO_STEEL_API_KEY`), driven over CDP with playwright-core and released when
  the run ends. `POST /api/steel-check` (runner secret) opens consumerhelpline.gov.in through Steel
  and reports it, to check the browser end to end. On the Mac, Chrome stays the browser.
- **Trigger.dev**, `trigger.config.ts` + `src/trigger/chase.ts`, with the Steel browser. Trigger.dev
  doesn't allow deploys on the free plan for this org, so it's parked; `pnpm exec trigger deploy`
  switches to it if that changes.

## Guardrails

- **Approvals**: the same policy runs in the cloud. Anything that needs the person pauses the case
  (needs you) with the approval saved; the app shows it on next open and the Mac resumes the very
  run the cloud paused.
- **Vault**: never in the cloud. The Mac scrubs phone, address, PIN and email to `{{vault.x}}`
  before sending anything. A step that needs one waits for the Mac (`waitForMac`).
- **Files**: the person's uploads stay on the Mac; only names and sizes go up.
- **Limits**: the model goes through `reco-cloud` with the person's daily ₹ allowance and the
  per-minute caps; on top, at most `RECO_CLOUD_RUNS_PER_DAY` (12) cloud runs per person per day,
  2 cases per person per round, 10 per round, one attempt each (a failed check is rescheduled an
  hour later, never retried in a loop).

## Set up on Vercel (by hand, once)

1. Vercel → Add New → Project → import `nxsumityadav/reco`.
   - Root Directory: `apps/cloud` · Framework Preset: Other · leave Build/Install as `vercel.json` says.
   - Environment Variables (Production): `SUPABASE_URL`, `SUPABASE_SECRET_KEY`,
     `RECO_CLOUD_RUNNER_SECRET`, `RECO_COMPOSIO_API_KEY`, `RECO_TINYFISH_API_KEY` (values from `.env.local`).
   - Deploy. Then Settings → Git → Production Branch: the branch that has this code (`main`).
2. Supabase → Integrations → Vault → add two secrets:
   - `reco_cloud_tick_url` = `https://<your-project>.vercel.app/api/tick`
   - `reco_cloud_runner_secret` = the same `RECO_CLOUD_RUNNER_SECRET`
3. Supabase → SQL editor: run `supabase/migrations/20261124000003_cloud_schedule.sql`.

Check: `curl -X POST https://<your-project>.vercel.app/api/tick` answers 401 (no secret); with the
secret it answers `{"candidates":0,"claimed":0,"started":0}` until a synced case falls due.
