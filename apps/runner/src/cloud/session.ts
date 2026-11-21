/**
 * A cloud session: the person's Mac is off, and something needs Reco now: they wrote in Telegram,
 * or a brand may have replied by email. One session per person at a time (cloud_session_start locks
 * them and leases every open case nobody else holds).
 *
 *   1. pull the open cases into a throwaway data folder (the same layout as the Mac's)
 *   2. hand queued Telegram updates to the same TelegramBridge the Mac uses (files wait for the Mac)
 *   3. run the mail watcher (Runner.watchMail: no AI, Reco's Composio as the person)
 *   4. wait for the runs those started, sending their questions and approvals to Telegram
 *   5. push every case that changed, the chat link and the mail seen, then let go
 */
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { exportThread } from "./checkpoint";
import type { RemoteCase, WorkerDb } from "./db";
import { fingerprint } from "./merge";
import { DEFAULT_RULES } from "./pick";
import { cloudTelegram } from "./telegram";
import { hydrate, LEASE_MINUTES, pushBack, syncMemoryBack, type RunDeps } from "./worker";
import type { Update } from "../telegram";

export interface SessionResult {
  started: boolean;
  cases: number;
  updates: number;
  pushed: number;
  error?: string;
}

/** How long a session keeps going: under the host's limit, leaving time to save. */
const SESSION_MS = Number(process.env.RECO_CLOUD_SESSION_SECONDS || 240) * 1000;

export async function runSession(userId: string, deps: Omit<RunDeps, "db"> & { db: WorkerDb; newRunId?: () => string }): Promise<SessionResult> {
  const run = deps.newRunId?.() ?? `ses_${crypto.randomUUID()}`;
  const leased = await deps.db.sessionStart(userId, run, LEASE_MINUTES, DEFAULT_RULES.macStaleMinutes);
  if (!leased) return { started: false, cases: 0, updates: 0, pushed: 0 };

  const db = deps.db.forUser(userId);
  const dir = mkdtempSync(join(tmpdir(), "reco-session-"));
  const result: SessionResult = { started: true, cases: leased.length, updates: 0, pushed: 0 };
  let telegramState: Awaited<ReturnType<typeof cloudTelegram>> = null;
  try {
    const account = await db.account();
    if (!account) throw new Error("No Reco Cloud account settings.");
    const pulled = (await Promise.all(leased.map((id) => db.pull(id)))).filter((r): r is RemoteCase => !!r);
    const memory = await db.memory();
    const { store, runner } = await hydrate(dir, userId, pulled, account, memory, deps, (e) => tg?.onEmit(e));
    const tg = await cloudTelegram(db, store, deps.telegramApi, () => runner);
    telegramState = tg;
    // What the agent's state looked like when pulled, to tell which cases changed.
    const before = new Map(pulled.map((r) => [r.id, fingerprint([r.data, r.rows, exportThread(runner.checkpoints, r.id)])]));
    const seenBefore = new Set(await db.mailSeen().catch(() => [] as string[]));
    store.saveMailSeen([...seenBefore]);

    const deadline = Date.now() + (deps.timeoutMs ?? SESSION_MS);
    // Telegram first (the person is waiting), then the mail watcher, then whatever came in since.
    let mailDone = false;
    while (Date.now() < deadline) {
      const updates = tg ? await db.takeTelegram("cloud", 20) : [];
      for (const u of updates) await tg!.bridge.handleUpdate(u.data as Update);
      result.updates += updates.length;
      if (!mailDone) {
        mailDone = true;
        await runner.watchMail();
      }
      await runner.idleAll(Math.max(1000, deadline - Date.now()));
      await tg?.flush();
      if (!updates.length) break;
    }

    // Save every case that changed (and any the person started from Telegram).
    for (const id of store.cases().map((c) => c.id)) {
      const r = pulled.find((x) => x.id === id);
      const now = fingerprint([store.case(id), store.thread(id), exportThread(runner.checkpoints, id)]);
      if (r && before.get(id) === now && store.auditLines(id).length <= r.audit.length) continue;
      const base: RemoteCase = r ?? { id, rev: 0, updatedBy: "cloud", leaseUntil: null, data: store.case(id)!, rows: [], files: [], checkpoint: null, audit: [] };
      await pushBack(db, store, runner, { userId, caseId: id, run, rev: r ? r.rev : (null as unknown as number) }, base);
      result.pushed++;
    }
    await syncMemoryBack(db, store, memory);
    const fresh = store.mailSeen().filter((m) => !seenBefore.has(m));
    await db.addMailSeen(fresh).catch(() => {});
    deps.log?.("cloud session finished", { user: userId.slice(0, 8), ...result });
    return result;
  } catch (e) {
    result.error = e instanceof Error ? e.message : String(e);
    deps.log?.("cloud session failed", { user: userId.slice(0, 8), error: result.error });
    return result;
  } finally {
    await deps.db.sessionEnd(userId, run, telegramState?.changedState() ?? null).catch(() => {});
    await deps.cleanup?.().catch(() => {});
    rmSync(dir, { recursive: true, force: true });
  }
}
