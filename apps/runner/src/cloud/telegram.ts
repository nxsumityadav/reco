/**
 * Telegram from the cloud side: while the Mac is off, whatever a cloud run produces (questions,
 * approvals, plans, Reco's replies, "New email from …") goes to the person's chat from here, using
 * the same TelegramBridge as the Mac. Only rows made in this run are sent: everything that was
 * already in the cases is primed as seen, and the Mac marks rows it pulls from the cloud as seen,
 * so nothing goes out twice.
 */
import type { Store } from "../store";
import { TelegramBridge, type TelegramRunner, type TelegramState } from "../telegram";
import type { CloudDb } from "./db";

export interface CloudTelegram {
  bridge: TelegramBridge;
  /** Hook for the Runner's events: send what's new in the case. */
  onEmit(e: { type: string; caseId?: string }): void;
  /** Send what's new in every case (after rows were added without an event). */
  notifyAll(): void;
  /** Wait for everything queued to be sent. */
  flush(): Promise<void>;
  /** The chat link if this session changed it (pairing, picking a case), else null. */
  changedState(): TelegramState | null;
}

const NOT_HERE: TelegramRunner = new Proxy({} as TelegramRunner, {
  get: () => () => {
    throw new Error("Not available in this run");
  },
});

export async function cloudTelegram(db: CloudDb, store: Store, apiBase?: string, runner?: () => TelegramRunner): Promise<CloudTelegram | null> {
  const [token, state] = await Promise.all([db.telegramToken().catch(() => null), db.telegramState().catch(() => null)]);
  if (!token || !state) return null;
  const { bot: _bot, ...initial } = state;
  let cur: TelegramState = initial;
  let changed = false;
  const bridge = new TelegramBridge(token, store, runner ?? (() => NOT_HERE), apiBase, {
    state: { get: () => cur, set: (next) => ((cur = next), (changed = true)) },
    receive: "push",
    canPause: false,
  });
  bridge.prime();
  let queue: Promise<void> = Promise.resolve();
  const notify = (ids: string[]) => {
    queue = queue.then(async () => {
      for (const id of ids) await bridge.notify(id).catch(() => {});
    });
  };
  return {
    bridge,
    onEmit: (e) => notify(e.caseId ? [e.caseId] : store.cases().map((c) => c.id)),
    notifyAll: () => notify(store.cases().map((c) => c.id)),
    flush: async () => {
      // Sends can queue more sends (a run finishing emits again): drain until it settles.
      for (let i = 0; i < 5; i++) {
        const q = queue;
        await q;
        if (q === queue) return;
      }
    },
    changedState: () => (changed ? cur : null),
  };
}
