# Reco 24/7 on Trigger.dev

Keeps chasing a signed-in Reco Cloud person's cases while their Mac is off.

```
Mac on   runner chases with the Mac's Chrome, pushes every change, heartbeat each minute
Mac off  reco-chase (every 5 min) → due cases whose heartbeat is > 10 min old → lease each
         reco-chase-case → same Runner + agent: Reco Cloud model (reco-cloud function),
                           Reco's Composio key with user_id = the person's Supabase id (the
                           identity reco-connect pins on the Mac), TinyFish search, Steel browser
         → results written back, lease released
Mac on   runner pulls first, shows approvals, carries on
```

The logic is in `apps/runner/src/cloud/` (tested with `pnpm --filter @reco/runner test`); the files
here only wire it to Trigger.dev.

## Guardrails

- **Approvals**: the same policy runs in the cloud. Anything that needs the person pauses the case
  (needs you) with the approval saved; the app shows it on next open and the Mac resumes the very
  run the cloud paused.
- **Vault**: never in the cloud. The Mac scrubs phone, address, PIN and email to `{{vault.x}}`
  before sending anything. A step that needs one waits for the Mac (`waitForMac`; the cloud skips
  the case until the Mac has run it).
- **Files**: the person's uploads stay on the Mac; only names and sizes go up. Reco's own drafts
  keep their text.
- **Limits**: the model goes through `reco-cloud` with the person's daily ₹ allowance and the
  per-minute caps; on top, at most `RECO_CLOUD_RUNS_PER_DAY` (12) cloud runs per person per day,
  2 cases per person per round, 10 per round, 5 at a time, one attempt each (a failed check is
  rescheduled an hour later, never retried in a loop).

## Deploy (you run these)

1. Supabase (dashboard): run the three `20261124*` migrations in the SQL editor, add the
   `RECO_CLOUD_RUNNER_SECRET` secret, redeploy `reco-cloud` with Verify JWT off (see
   `supabase/README.md`).
2. Add `RECO_CLOUD_RUNNER_SECRET` (the same value) to the repo's `.env.local`.
3. Deploy the tasks. With `.env.local` loaded, the project ref is read and these are copied to
   Trigger.dev's environment variables: `SUPABASE_URL`, `SUPABASE_SECRET_KEY`,
   `RECO_CLOUD_RUNNER_SECRET`, `RECO_COMPOSIO_API_KEY`, `RECO_TINYFISH_API_KEY`,
   `RECO_STEEL_API_KEY` and the optional `RECO_CLOUD_*` limits.

   ```bash
   cd apps/cloud
   set -a; source ../../.env.local; set +a
   npx trigger.dev@latest deploy
   ```

4. Ship a new app build: the app now hands the runner the publishable key so it can sync.

Try it locally first with `npx trigger.dev@latest dev` (same env loading), then trigger
`reco-chase` from the Trigger.dev dashboard's Test page.
