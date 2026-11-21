/**
 * Reco 24/7, the cloud side. Called by the Trigger.dev tasks in apps/cloud:
 *
 *   chaseTick       every few minutes: due cases whose person's Mac is off → claim (lease) each
 *   runClaimedCase  one claimed case: pull its cloud copy into a throwaway data folder, run the very
 *                   same Runner and agent the Mac runs (scheduled check), push the result back,
 *                   let go of the lease
 *
 * The model is Reco Cloud's (the reco-cloud function, with the same daily ₹ and per-minute limits
 * as on the Mac), apps go through Reco's Composio with the person's Supabase id, search is Reco's
 * TinyFish, and the browser is a Steel session. The vault isn't here: steps that need it wait for
 * the Mac (vault.elsewhere), and approvals pause the case until the person opens the app.
 */
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { remoteVault, type GuardedTool } from "@reco/agent";
import { Runner, type RunnerOptions, type Secrets } from "../runs";
import { Store, type CaseRow, type FileRow, type Settings } from "../store";
import { importThread } from "./checkpoint";
import type { CloudDb, DueRow, RemoteCase, WorkerDb } from "./db";
import { DEFAULT_RULES, pickDue, type PickRules } from "./pick";
import { casePayload } from "./sync";
import { cloudTelegram, type CloudTelegram } from "./telegram";

export interface Claim {
  userId: string;
  caseId: string;
  run: string;
  rev: number;
}

export interface TickResult {
  candidates: number;
  claimed: Claim[];
}

export const LEASE_MINUTES = Number(process.env.RECO_CLOUD_LEASE_MINUTES) || 20;

/** Pick due cases and lease them. The caller starts one run per claim. */
export async function chaseTick(db: WorkerDb, o: { now?: Date; rules?: Partial<Omit<PickRules, "now">>; newRunId?: () => string } = {}): Promise<TickResult> {
  const rules: PickRules = { ...DEFAULT_RULES, ...o.rules, now: o.now ?? new Date() };
  const cands: DueRow[] = await db.due(200);
  const claimed: Claim[] = [];
  for (const c of pickDue(cands, rules)) {
    const run = o.newRunId?.() ?? `run_${crypto.randomUUID()}`;
    const rev = await db.claim({ userId: c.userId, id: c.id, run, leaseMinutes: LEASE_MINUTES, macStaleMinutes: rules.macStaleMinutes, dailyRuns: rules.dailyRuns });
    if (rev != null) claimed.push({ userId: c.userId, caseId: c.id, run, rev });
  }
  return { candidates: cands.length, claimed };
}

export interface WorkerKeys {
  /** The reco-cloud function's OpenAI-compatible base URL (…/functions/v1/reco-cloud/v1). */
  cloudUrl: string;
  /** Shared secret the function accepts from this worker (RECO_CLOUD_RUNNER_SECRET). */
  runnerSecret: string;
  composio?: string;
  tinyfish?: string;
  steel?: string;
}

export type Outcome = "done" | "needs_you" | "waiting_for_mac" | "failed";

export interface RunDeps {
  db: WorkerDb;
  keys: WorkerKeys;
  /** Tests swap these. */
  browser?: RunnerOptions["browser"];
  composioTools?: () => Promise<GuardedTool[]>;
  composioClient?: RunnerOptions["composioClient"];
  /** Release Steel sessions and the like once the run is over. */
  cleanup?: () => Promise<void>;
  /** How long one check may run (a host's own time limit, minus a margin). Default 12 minutes. */
  timeoutMs?: number;
  /** Telegram's API base (tests). */
  telegramApi?: string;
  log?: (msg: string, data?: Record<string, unknown>) => void;
}

/** One claimed case, start to finish. Always lets go of the lease. */
export async function runClaimedCase(claim: Claim, deps: RunDeps): Promise<{ outcome: Outcome; status?: string; error?: string }> {
  const db = deps.db.forUser(claim.userId);
  const dir = mkdtempSync(join(tmpdir(), "reco-cloud-"));
  let pulled: RemoteCase | null = null;
  let ran: { store: Store; runner: Runner; memory: { path: string; content: string }[] } | null = null;
  // Telegram: what this run produces goes to the person's chat (the Mac isn't there to send it).
  let tg: CloudTelegram | null = null;
  try {
    pulled = await db.pull(claim.caseId);
    if (!pulled) throw new Error("The case is no longer in the cloud.");
    const account = await db.account();
    if (!account) throw new Error("No Reco Cloud account settings.");
    const memory = await db.memory();
    ran = { ...(await hydrate(dir, claim.userId, [pulled], account, memory, deps, (e) => tg?.onEmit(e))), memory };
    tg = await cloudTelegram(db, ran.store, deps.telegramApi);
    const { store, runner } = ran;

    // Say where this check ran, so the person knows why it happened with the Mac off.
    store.push(claim.caseId, { type: "notice", tone: "info", text: "Reco checked this case from Reco Cloud while your Mac was off." });
    const after = await runner.chase(claim.caseId, deps.timeoutMs);

    await tg?.flush();
    await pushBack(db, store, runner, claim, pulled);
    await syncMemoryBack(db, store, memory);
    const outcome: Outcome = !after ? "failed" : after.waitForMac ? "waiting_for_mac" : after.status === "needs_you" ? "needs_you" : "done";
    await deps.db.finish(claim.run, outcome);
    deps.log?.("cloud run finished", { case: claim.caseId, outcome, status: after?.status });
    return { outcome, status: after?.status };
  } catch (e) {
    const error = e instanceof Error ? e.message : String(e);
    deps.log?.("cloud run failed", { case: claim.caseId, error });
    // Keep whatever the run already did (an email it sent must stay on record), and don't leave
    // the case due right away (the next tick would take it again): try again in an hour.
    let saved = false;
    if (ran && pulled && ran.store.case(claim.caseId)) {
      try {
        ran.store.patchCase(claim.caseId, { status: "waiting", nextCheckAt: new Date(Date.now() + 3600_000).toISOString() });
        ran.store.push(claim.caseId, { type: "notice", tone: "error", text: retryText(error) });
        tg?.notifyAll();
        await tg?.flush();
        await pushBack(db, ran.store, ran.runner, claim, pulled);
        await syncMemoryBack(db, ran.store, ran.memory).catch(() => {});
        saved = true;
      } catch {
        /* fall back to the minimal update below */
      }
    }
    if (!saved && pulled) await retryLater(db, claim, pulled, error).catch(() => {});
    await deps.db.finish(claim.run, "failed", error).catch(() => {});
    return { outcome: "failed", error };
  } finally {
    await deps.cleanup?.().catch(() => {});
    rmSync(dir, { recursive: true, force: true });
  }
}

const retryText = (error: string) =>
  `Reco couldn't finish checking this from Reco Cloud (${error.slice(0, 160)}). It'll try again in an hour, or as soon as your Mac is on.`;

/** A throwaway data folder laid out exactly like the Mac's, from the cloud copy of these cases. */
export async function hydrate(
  dir: string,
  userId: string,
  cases: RemoteCase[],
  account: NonNullable<Awaited<ReturnType<CloudDb["account"]>>>,
  memory: { path: string; content: string }[],
  deps: Pick<RunDeps, "keys" | "browser" | "composioTools" | "composioClient">,
  emit: (e: { type: "case" | "state" | "stream"; caseId?: string }) => void = () => {},
) {
  const store = new Store(dir);
  // Settings as on the Mac, but always Reco Cloud's model and keys here.
  const settings: Settings = { ...store.settings(), ...(account.settings as Partial<Settings>), modelsMode: "cloud", keysMode: "cloud", onboarded: true };
  writeFileSync(store.p("settings.json"), JSON.stringify(settings));
  if (account.brands) writeFileSync(store.p("brands.json"), JSON.stringify(account.brands));
  for (const m of memory) {
    if (m.path.includes("..")) continue;
    mkdirSync(dirname(store.p("memory", m.path)), { recursive: true });
    writeFileSync(store.p("memory", m.path), m.content);
  }
  for (const r of cases) {
    store.putCaseRaw(r.data);
    store.setThread(r.id, r.rows);
    store.putFileRows(r.files.map((f) => fileRow(store, f)));
    store.appendAudit(r.id, r.audit.map((a) => JSON.stringify(a.line)));
  }

  const secrets: Secrets = {
    models: [],
    services: { ...(deps.keys.composio ? { composio: deps.keys.composio } : {}), ...(deps.keys.tinyfish ? { tinyfish: deps.keys.tinyfish } : {}) },
    vault: {},
  };
  const runner = new Runner(store, secrets, emit, {
    userId,
    browser: deps.browser ?? null,
    vault: remoteVault(account.vaultFields),
    // Reco's Composio and TinyFish keys are right here: use them directly, as this person.
    onServer: true,
    composioTools: deps.composioTools,
    composioClient: deps.composioClient,
  });
  for (const r of cases) importThread(runner.checkpoints, r.id, r.checkpoint);
  runner.setCloud({ url: deps.keys.cloudUrl, token: deps.keys.runnerSecret, headers: { "x-reco-user": userId } });
  return { store, runner };
}

/** A cloud file row as the Runner expects it. The person's own files have no text here. */
function fileRow(store: Store, f: RemoteCase["files"][number]): FileRow {
  return {
    id: f.id,
    caseId: f.case_id,
    name: f.name,
    kind: f.kind as FileRow["kind"],
    origin: f.origin,
    size: f.size,
    path: join("files", f.case_id, `${f.id}-cloud`),
    text:
      f.origin === "reco" && f.text != null
        ? f.text
        : "(This file stays on the user's Mac, so its text isn't available while the Mac is off. Use what's in the conversation, or wait for the Mac if you need it.)",
    createdAt: f.created_at,
    ...(f.remote ? { remote: f.remote } : {}),
  };
}

/** Everything the run changed, written back under the lease, which is then released. */
export async function pushBack(db: CloudDb, store: Store, runner: Runner, claim: Claim, pulled: RemoteCase) {
  const { fingerprint } = await import("./merge");
  const base = {
    rows: Object.fromEntries(pulled.rows.map((r) => [r.id, fingerprint(r)])),
    files: {} as Record<string, string>,
    checkpoint: undefined,
    // Lines already in the cloud were laid down first; only the run's own go up.
    audit: pulled.audit.length,
  };
  const { input } = casePayload(store, runner.checkpoints, claim.caseId, base, { stripFiles: false });
  // Only Reco's own new drafts go up; the person's files were only ever names here.
  input.files = input.files.filter((f) => f.origin === "reco" && !pulled.files.some((x) => x.id === f.id));
  const res = await db.push({ ...input, baseRev: claim.rev, leaseRun: claim.run, release: true });
  if (!res.ok) throw new Error(`Couldn't save the run (${res.reason}).`);
}

/** Memory the cloud run learned. Only changed files; the Mac merges them on its next sync. */
export async function syncMemoryBack(db: CloudDb, store: Store, before: { path: string; content: string }[]) {
  const was = new Map(before.map((m) => [m.path, m.content]));
  for (const m of store.memory()) if (was.get(m.path) !== m.content) await db.putMemory(m.path, m.content, "agent");
}

async function retryLater(db: CloudDb, claim: Claim, pulled: RemoteCase, error: string) {
  const data: CaseRow = { ...pulled.data, status: "waiting", nextCheckAt: new Date(Date.now() + 3600_000).toISOString(), updatedAt: new Date().toISOString() };
  const notice = {
    id: crypto.randomUUID(),
    at: new Date().toISOString(),
    type: "notice" as const,
    tone: "error" as const,
    text: retryText(error),
  };
  await db.push({ id: claim.caseId, baseRev: claim.rev, data, rows: [notice], files: [], audit: [], leaseRun: claim.run, release: true });
}
