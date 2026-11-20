/**
 * Steel cloud browsers for cloud runs (the Mac's own Chrome isn't there when it's off). A session is
 * started the first time a run opens a page and released when the run ends.
 * https://docs.steel.dev — POST /v1/sessions, then CDP at wss://connect.steel.dev.
 */
import { createRequire } from "node:module";
import type { BrowserSession } from "@reco/agent";
import { cdpBrowser } from "../browser";

const API = "https://api.steel.dev/v1";

export interface SteelSession {
  id: string;
  cdpUrl: string;
  release(): Promise<void>;
}

export async function startSteel(apiKey: string, f: typeof fetch = fetch): Promise<SteelSession> {
  const res = await f(`${API}/sessions`, {
    method: "POST",
    headers: { "steel-api-key": apiKey, "content-type": "application/json" },
    // Ten minutes is plenty for one check; Steel ends it by itself after that.
    body: JSON.stringify({ timeout: 10 * 60_000, blockAds: true }),
    signal: AbortSignal.timeout(30_000),
  });
  if (!res.ok) throw new Error(`Couldn't start a cloud browser (Steel ${res.status}): ${(await res.text()).slice(0, 200)}`);
  const s = (await res.json()) as { id: string; websocketUrl?: string };
  const cdpUrl = s.websocketUrl?.includes("apiKey=") ? s.websocketUrl : `wss://connect.steel.dev?apiKey=${encodeURIComponent(apiKey)}&sessionId=${encodeURIComponent(s.id)}`;
  return {
    id: s.id,
    cdpUrl,
    release: async () => {
      await f(`${API}/sessions/${encodeURIComponent(s.id)}/release`, { method: "POST", headers: { "steel-api-key": apiKey }, signal: AbortSignal.timeout(15_000) }).catch(() => {});
    },
  };
}

/** agent-browser in the worker: AGENT_BROWSER_BIN, else the npm package's launcher. */
export function agentBrowserBin(): string {
  if (process.env.AGENT_BROWSER_BIN) return process.env.AGENT_BROWSER_BIN;
  return createRequire(import.meta.url).resolve("agent-browser/bin/agent-browser.js");
}

/**
 * A browser factory for the Runner: each case gets a Steel session on first use. `releaseAll`
 * ends them (call it when the run is over, whatever happened).
 */
export function steelBrowsers(apiKey: string) {
  const live: SteelSession[] = [];
  let bin: string | null = null;
  return {
    open(caseId: string, onPage: (url: string) => void): BrowserSession {
      let inner: BrowserSession | null = null;
      const get = async () => {
        if (inner) return inner;
        const s = await startSteel(apiKey);
        live.push(s);
        bin ??= agentBrowserBin();
        inner = cdpBrowser({ bin, cdpUrl: s.cdpUrl, session: `reco-${caseId}-${s.id.slice(0, 8)}`, onPage, onClose: s.release });
        return inner;
      };
      return {
        open: async (url) => (await get()).open(url),
        snapshot: async () => (await get()).snapshot(),
        fill: async (ref, value) => (await get()).fill(ref, value),
        click: async (ref) => (await get()).click(ref),
        upload: async (ref, path) => (await get()).upload(ref, path),
        liveUrl: () => null,
        close: async () => inner?.close(),
      };
    },
    async releaseAll() {
      await Promise.all(live.splice(0).map((s) => s.release()));
    },
  };
}
