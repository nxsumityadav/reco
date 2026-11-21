/**
 * Reco 24/7 on Trigger.dev. Deploy from this folder with the repo's .env.local loaded, so the
 * project ref is known and the worker's keys are synced to Trigger.dev's environment:
 *
 *   set -a; source ../../.env.local; set +a
 *   npx trigger.dev@latest deploy
 *
 * The keys never go into the Mac app: they live in Trigger.dev's environment variables.
 */
import { additionalPackages, syncEnvVars } from "@trigger.dev/build/extensions/core";
import { defineConfig } from "@trigger.dev/sdk";

/** What the worker needs at run time. Only these leave your machine, and only to Trigger.dev. */
const WORKER_ENV = [
  "SUPABASE_URL",
  "SUPABASE_SECRET_KEY",
  "RECO_CLOUD_RUNNER_SECRET",
  "RECO_COMPOSIO_API_KEY",
  "RECO_TINYFISH_API_KEY",
  "RECO_STEEL_API_KEY",
  "RECO_CLOUD_RUNS_PER_DAY",
  "RECO_CLOUD_MAC_STALE_MINUTES",
  "RECO_CLOUD_CASES_PER_USER",
  "RECO_CLOUD_CASES_PER_TICK",
  "RECO_CLOUD_LEASE_MINUTES",
];

export default defineConfig({
  project: process.env.TRIGGER_PROJECT_REF || "proj_yzewnxdbtqmypsyfjolh",
  runtime: "node-22",
  dirs: ["./src/trigger"],
  logLevel: "info",
  // One check of one case: a few model calls, Gmail, maybe a page or two. Twelve minutes at most.
  maxDuration: 15 * 60,
  // A failed check is rescheduled an hour later by the worker itself; never retried in a loop
  // (each attempt spends Reco Cloud money and counts against the person's daily cap).
  retries: { enabledInDev: false, default: { maxAttempts: 1 } },
  build: {
    // playwright-core drives the Steel browser over CDP; it finds its own files at run time, so it's
    // installed in the image rather than bundled.
    external: ["agent-browser", "playwright-core"],
    extensions: [
      additionalPackages({ packages: ["playwright-core@1.65.1"] }),
      syncEnvVars(() => WORKER_ENV.filter((k) => process.env[k]).map((name) => ({ name, value: process.env[name]! }))),
    ],
  },
});
