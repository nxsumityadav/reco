/**
 * Reco 24/7: keeps chasing a person's cases while their Mac is off.
 *
 *   reco-chase       every 5 minutes: due cases whose Mac has gone quiet → lease each one
 *   reco-chase-case  one leased case: the same agent the Mac runs, with Reco Cloud's model,
 *                    Reco's Composio (the person's own Gmail), TinyFish search and a Steel browser
 *
 * The logic lives in apps/runner/src/cloud/worker.ts (tested there); this file only wires it to
 * Trigger.dev and the environment.
 */
import { logger, queue, schedules, task } from "@trigger.dev/sdk";
import { restWorkerDb } from "@reco/runner/src/cloud/db";
import { steelBrowsers } from "@reco/runner/src/cloud/steel";
import { chaseTick, runClaimedCase, type Claim } from "@reco/runner/src/cloud/worker";

function need(name: string) {
  const v = process.env[name];
  if (!v) throw new Error(`${name} is not set in Trigger.dev's environment variables`);
  return v;
}

const db = () => {
  const key = need("SUPABASE_SECRET_KEY");
  return restWorkerDb({ url: need("SUPABASE_URL"), apikey: key, token: key });
};

/** Cloud runs share Reco Cloud's model budget: a few at a time is plenty. */
const cases = queue({ name: "reco-cases", concurrencyLimit: 5 });

export const chaseCase = task({
  id: "reco-chase-case",
  queue: cases,
  maxDuration: 15 * 60,
  run: async (claim: Claim) => {
    const steel = process.env.RECO_STEEL_API_KEY ? steelBrowsers(process.env.RECO_STEEL_API_KEY) : null;
    const result = await runClaimedCase(claim, {
      db: db(),
      keys: {
        cloudUrl: `${need("SUPABASE_URL").replace(/\/$/, "")}/functions/v1/reco-cloud/v1`,
        runnerSecret: need("RECO_CLOUD_RUNNER_SECRET"),
        composio: process.env.RECO_COMPOSIO_API_KEY,
        tinyfish: process.env.RECO_TINYFISH_API_KEY,
      },
      browser: steel ? (caseId, onPage) => steel.open(caseId, onPage) : null,
      cleanup: async () => steel?.releaseAll(),
      log: (msg, data) => logger.info(msg, data),
    });
    if (result.outcome === "failed") logger.warn("cloud run failed", { case: claim.caseId, error: result.error });
    return result;
  },
});

export const chase = schedules.task({
  id: "reco-chase",
  cron: "*/5 * * * *",
  maxDuration: 120,
  run: async () => {
    const { candidates, claimed } = await chaseTick(db());
    logger.info("due cases", { candidates, claimed: claimed.length });
    if (claimed.length) {
      // The run id doubles as the idempotency key: a claim is started exactly once.
      await chaseCase.batchTrigger(claimed.map((c) => ({ payload: c, options: { idempotencyKey: c.run, tags: [`user_${c.userId}`] } })));
    }
    return { candidates, claimed: claimed.length };
  },
});
