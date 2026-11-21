/**
 * The Mac's link to Reco Cloud: the signed-in session the app hands over (POST /cloud), passed on
 * to the Runner (Reco Cloud's model, and connectors through reco-connect), the 24/7 sync, and
 * Telegram through Reco's webhook (so the bot keeps answering while the Mac is off).
 * Held in memory only.
 */
import type { VaultField } from "@reco/agent";
import type { Runner } from "../runs";
import type { Store } from "../store";
import type { TelegramBridge, TelegramOptions, TelegramState, Update } from "../telegram";
import { restDb, userIdOf, type CloudDb } from "./db";
import { CloudSync } from "./sync";

export interface CloudSession {
  /** reco-cloud's OpenAI-compatible base URL (…/functions/v1/reco-cloud/v1). */
  url: string;
  /** The person's access token (refreshed by the app about hourly). */
  token: string;
  /** The project's publishable key, for the sync's REST calls. */
  anonKey?: string;
}

/** The Mac's Telegram bridge, which the link switches between polling and Reco's webhook queue. */
export interface TelegramHost {
  token: string;
  current(): TelegramBridge | null;
  use(opts: TelegramOptions): void;
}

/** How often the Mac reads queued Telegram updates while it's on. */
const TELEGRAM_POLL_MS = 3000;

export class CloudLink {
  private session: (CloudSession & { supabaseUrl: string; userId: string }) | null = null;
  private sync: CloudSync | null = null;
  private db: CloudDb | null = null;
  private tgTimer: ReturnType<typeof setInterval> | null = null;
  private tgBusy = false;
  telegramError: string | null = null;

  constructor(
    private o: {
      store: Store;
      runner: () => Runner;
      vault: Partial<Record<VaultField, string>>;
      emit: (e: { type: "state" | "case"; caseId?: string }) => void;
      telegram?: TelegramHost;
      fetch?: typeof fetch;
    },
  ) {}

  /** The app signed in, refreshed its token, or signed out (null). */
  set(s: CloudSession | null) {
    const userId = s?.token ? userIdOf(s.token) : null;
    const runner = this.o.runner();
    if (!s?.url || !s.token || !userId) {
      const was = !!this.session;
      this.session = null;
      runner.setCloud(null);
      this.sync?.stop();
      this.sync = null;
      this.db = null;
      if (was) void this.telegramLocal();
      return;
    }
    const supabaseUrl = s.url.replace(/\/functions\/v1\/.*$/, "");
    const before = this.session;
    this.session = { ...s, supabaseUrl, userId };
    runner.setCloud({ url: s.url, token: s.token });
    if (!s.anonKey) return; // an older app build: Reco Cloud's model works, the sync waits for an update
    if (this.sync && before?.userId === userId) return; // a refreshed token: the sync reads it live
    this.sync?.stop();
    const thisToken = () => this.session?.token ?? "";
    this.db = restDb({
      url: supabaseUrl,
      apikey: s.anonKey,
      get token() {
        return thisToken();
      },
      userId,
      fetch: this.o.fetch,
    });
    this.sync = new CloudSync({
      store: this.o.store,
      checkpoints: runner.checkpoints,
      vault: this.o.vault,
      userId,
      db: this.db,
      onPulled: (caseId) => {
        // The cloud already sent these rows to Telegram: never send them again from here.
        this.o.telegram?.current()?.markSeen(this.o.store.thread(caseId).map((r) => r.id));
        this.o.emit({ type: "state" });
        this.o.emit({ type: "case", caseId });
        runner.resumeWaiting(caseId);
      },
    });
    void this.sync.start();
    void this.telegramCloud();
  }

  /** A cloud run is working on this case: the Mac waits. */
  leased(caseId: string) {
    return this.sync?.leased(caseId) ?? false;
  }

  /** Heartbeat, pull, push (each minute, before the Mac's own scheduled checks). */
  async cycle() {
    await this.sync?.cycle();
  }

  status() {
    return { signedIn: !!this.session, sync: this.sync?.status() ?? null, telegram: this.tgTimer ? "cloud" : this.o.telegram ? "local" : null, telegramError: this.telegramError };
  }

  // ── Telegram ───────────────────────────────────────────────────────────────────────────────────
  /** Points the bot at Reco's webhook, then reads its queue from here while the Mac is on. */
  private async telegramCloud() {
    const host = this.o.telegram;
    const s = this.session;
    const db = this.db;
    if (!host || !s || !db) return;
    const f = this.o.fetch ?? fetch;
    try {
      const res = await f(`${s.supabaseUrl}/functions/v1/reco-telegram/register`, {
        method: "POST",
        headers: { authorization: `Bearer ${s.token}`, "content-type": "application/json", ...(s.anonKey ? { apikey: s.anonKey } : {}) },
        // The chat already paired on this Mac carries over, so nobody has to pair again.
        body: JSON.stringify({ token: host.token, state: this.o.store.settings().telegram ?? {} }),
        signal: AbortSignal.timeout(30_000),
      });
      if (!res.ok) throw new Error((await res.json().catch(() => ({})))?.error?.message ?? `reco-telegram ${res.status}`);
      this.telegramError = null;
    } catch (e) {
      // Not deployed yet, or offline: keep polling from the Mac as before.
      this.telegramError = e instanceof Error ? e.message : String(e);
      return;
    }

    // The chat link now lives in the cloud row, shared with cloud sessions.
    let cache: TelegramState = (await db.telegramState().catch(() => null)) ?? {};
    delete (cache as { bot?: string }).bot;
    const state = {
      get: () => cache,
      set: (next: TelegramState) => {
        cache = next;
        void db.setTelegramState(next).catch(() => {});
      },
    };
    host.use({ receive: "push", state });
    if (this.tgTimer) clearInterval(this.tgTimer);
    let polls = 0;
    this.tgTimer = setInterval(async () => {
      if (this.tgBusy || this.db !== db) return;
      this.tgBusy = true;
      try {
        // Refresh the chat link now and then: a cloud session may have paired or switched case.
        if (++polls % 10 === 0) {
          const fresh = await db.telegramState().catch(() => null);
          if (fresh) {
            delete (fresh as { bot?: string }).bot;
            cache = fresh;
          }
        }
        const updates = await db.takeTelegram("mac", 20);
        for (const u of updates) await host.current()?.handleUpdate(u.data as Update);
      } catch {
        /* offline for a moment: try again next poll */
      } finally {
        this.tgBusy = false;
      }
    }, TELEGRAM_POLL_MS);
  }

  /** Signed out: the bot goes back to being polled from this Mac. */
  private async telegramLocal() {
    if (this.tgTimer) clearInterval(this.tgTimer);
    this.tgTimer = null;
    const host = this.o.telegram;
    if (!host) return;
    const f = this.o.fetch ?? fetch;
    await f(`https://api.telegram.org/bot${host.token}/deleteWebhook`, { method: "POST", signal: AbortSignal.timeout(15_000) }).catch(() => {});
    host.use({ receive: "poll" });
  }
}
