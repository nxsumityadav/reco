/**
 * The Mac's link to Reco Cloud: the signed-in session the app hands over (POST /cloud), Reco
 * Cloud's model and connectors through it, and the 24/7 sync. Held in memory only.
 */
import type { VaultField } from "@reco/agent";
import type { Runner } from "../runs";
import type { Store } from "../store";
import { recoComposio } from "./composio";
import { restDb, userIdOf } from "./db";
import { CloudSync } from "./sync";

export interface CloudSession {
  /** reco-cloud's OpenAI-compatible base URL (…/functions/v1/reco-cloud/v1). */
  url: string;
  /** The person's access token (refreshed by the app about hourly). */
  token: string;
  /** The project's publishable key, for the sync's REST calls. */
  anonKey?: string;
}

export class CloudLink {
  private session: (CloudSession & { supabaseUrl: string; userId: string }) | null = null;
  private sync: CloudSync | null = null;
  readonly composio = recoComposio(() => this.session);

  constructor(
    private o: { store: Store; runner: () => Runner; vault: Partial<Record<VaultField, string>>; emit: (e: { type: "state" | "case"; caseId?: string }) => void },
  ) {}

  /** The app signed in, refreshed its token, or signed out (null). */
  set(s: CloudSession | null) {
    const userId = s?.token ? userIdOf(s.token) : null;
    const runner = this.o.runner();
    if (!s?.url || !s.token || !userId) {
      this.session = null;
      runner.setCloud(null);
      this.sync?.stop();
      this.sync = null;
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
    this.sync = new CloudSync({
      store: this.o.store,
      checkpoints: runner.checkpoints,
      vault: this.o.vault,
      userId,
      db: restDb({
        url: supabaseUrl,
        apikey: s.anonKey,
        get token() {
          return thisToken();
        },
        userId,
      }),
      onPulled: (caseId) => {
        this.o.emit({ type: "state" });
        this.o.emit({ type: "case", caseId });
        runner.resumeWaiting(caseId);
      },
    });
    void this.sync.start();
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
    return { signedIn: !!this.session, sync: this.sync?.status() ?? null };
  }
}
