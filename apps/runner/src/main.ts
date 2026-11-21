/**
 * Reco local runner. Started by the desktop app with:
 *   RECO_PORT        port on 127.0.0.1
 *   RECO_TOKEN       per-launch secret the app sends with every request
 *   RECO_DATA_DIR    where cases, files and memory live
 *   RECO_SECRETS     JSON with model keys, service keys and vault fields, read from the Keychain
 *                    by the app and passed only through this process's environment
 */
import { serve } from "@hono/node-server";
import { CloudLink } from "./cloud/link";
import { Runner, type Secrets } from "./runs";
import { createServer } from "./server";
import { Store } from "./store";
import { TelegramBridge, type TelegramOptions } from "./telegram";

const port = Number(process.env.RECO_PORT ?? 8788);
const token = process.env.RECO_TOKEN ?? "";
const dataDir = process.env.RECO_DATA_DIR ?? "./.data";
if (!token) {
  console.error("RECO_TOKEN is required");
  process.exit(1);
}

let secrets: Secrets = { models: [], services: {}, vault: {} };
try {
  secrets = { ...secrets, ...JSON.parse(process.env.RECO_SECRETS ?? "{}") };
} catch {
  console.error("RECO_SECRETS is not valid JSON; starting without keys");
}
delete process.env.RECO_SECRETS; // don't leak to child processes

const store = new Store(dataDir);
const listeners = new Set<(e: { type: string; caseId?: string }) => void>();
const emit = (e: { type: string; caseId?: string }) => listeners.forEach((l) => l(e));

// Telegram: updates and approvals in the person's own bot chat, when they've added a bot token.
// Signed out it polls Telegram from here; signed in to Reco Cloud its webhook is reco-telegram and
// the cloud link hands this bridge the queued updates (so it keeps working while the Mac is off).
const botToken = secrets.services.telegram ?? "";
let telegram: TelegramBridge | null = null;
const telegramHost = botToken
  ? {
      token: botToken,
      current: () => telegram,
      use(opts: TelegramOptions) {
        telegram?.stop();
        telegram = new TelegramBridge(botToken, store, () => runner, undefined, opts);
        void telegram.start();
      },
    }
  : undefined;

// Reco Cloud's 24/7 sync (see cloud/link.ts): the signed-in session, heartbeat, push and pull.
const cloud: CloudLink = new CloudLink({ store, runner: () => runner, vault: secrets.vault, emit, telegram: telegramHost });
// A case a cloud run is working on right now waits on this Mac until the run hands it back.
const runner = new Runner(store, secrets, emit, { elsewhere: (id) => cloud.leased(id) });

if (telegramHost) {
  telegramHost.use({ receive: "poll" });
  let queue = Promise.resolve();
  listeners.add((e) => {
    const ids = e.caseId ? [e.caseId] : store.cases().filter((c) => c.status !== "resolved").map((c) => c.id);
    queue = queue.then(async () => {
      for (const id of ids) await telegram?.notify(id);
    });
  });
}

const app = createServer({ store, runner: () => runner, token, listeners, telegram: () => telegram, cloud });

serve({ fetch: app.fetch, hostname: "127.0.0.1", port }, (info) => {
  console.log(`reco-runner listening on http://127.0.0.1:${info.port}`);
});

// Scheduled checks while the Mac is awake. Sync first: the cloud may have worked a case while the
// Mac slept, and a case a cloud run holds right now is left alone.
setInterval(() => void cloud.cycle().finally(() => runner.tick()), 60_000);

for (const sig of ["SIGINT", "SIGTERM"] as const) process.on(sig, () => process.exit(0));
// A stray failed promise (a background check, a sync) is logged; it doesn't stop every case.
process.on("unhandledRejection", (e) => console.error("[unhandled]", e instanceof Error ? e.stack ?? e.message : e));
// When the app started us, exit as soon as it goes away (its pipe to our stdin closes).
if (process.env.RECO_PARENT === "app") {
  process.stdin.on("end", () => process.exit(0));
  process.stdin.resume();
}
