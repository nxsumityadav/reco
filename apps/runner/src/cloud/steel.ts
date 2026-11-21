/**
 * Steel cloud browsers for cloud runs: the Mac's own Chrome isn't there when it's off.
 *
 * A Steel session is started the first time a run opens a page, driven over CDP with
 * playwright-core (pure JavaScript, so it runs on Vercel's functions and on Trigger.dev alike), and
 * released when the run ends, whatever happened, so Steel stops billing. Snapshots are Playwright's
 * AI snapshots with refs like [ref=e3]; fill and click take the ref.
 *
 * https://docs.steel.dev: POST /v1/sessions, CDP at wss://connect.steel.dev, POST /v1/sessions/:id/release
 */
import type { BrowserSession } from "@reco/agent";

const API = "https://api.steel.dev/v1";
const SNAPSHOT_CHARS = 12_000;

export interface SteelSession {
  id: string;
  cdpUrl: string;
  release(): Promise<void>;
}

export async function startSteel(apiKey: string, f: typeof fetch = fetch, connect = "wss://connect.steel.dev"): Promise<SteelSession> {
  const res = await f(`${API}/sessions`, {
    method: "POST",
    headers: { "steel-api-key": apiKey, "content-type": "application/json" },
    // Steel ends a session by itself after this, even if a run never gets to release it.
    body: JSON.stringify({ timeout: 10 * 60_000, blockAds: true }),
    signal: AbortSignal.timeout(30_000),
  });
  if (!res.ok) throw new Error(`Couldn't start a cloud browser (Steel ${res.status}): ${(await res.text()).slice(0, 200)}`);
  const s = (await res.json()) as { id: string; websocketUrl?: string };
  let released = false;
  return {
    id: s.id,
    // Steel's own URL carries a token scoped to this session, so the API key stays out of URLs and
    // logs. Older responses had no token: then the key goes in the URL, as Steel's docs describe.
    cdpUrl:
      s.websocketUrl && /[?&]token=/.test(s.websocketUrl) && connect === "wss://connect.steel.dev"
        ? s.websocketUrl
        : `${connect}?apiKey=${encodeURIComponent(apiKey)}&sessionId=${encodeURIComponent(s.id)}`,
    release: async () => {
      if (released) return;
      released = true;
      await f(`${API}/sessions/${encodeURIComponent(s.id)}/release`, { method: "POST", headers: { "steel-api-key": apiKey }, signal: AbortSignal.timeout(15_000) }).catch(() => {});
    },
  };
}

/** A Steel session's state, from Steel (for checking it really was released). */
export async function steelStatus(apiKey: string, id: string, f: typeof fetch = fetch): Promise<string | null> {
  const res = await f(`${API}/sessions/${encodeURIComponent(id)}`, { headers: { "steel-api-key": apiKey }, signal: AbortSignal.timeout(15_000) });
  if (!res.ok) return null;
  return ((await res.json()) as { status?: string }).status ?? null;
}

type Page = import("playwright-core").Page;
type Browser = import("playwright-core").Browser;

/**
 * A browser factory for the Runner: each case gets its own Steel session on first use. Call
 * `releaseAll` when the run is over (the worker does, in its cleanup), whatever happened.
 */
export function steelBrowsers(apiKey: string, f: typeof fetch = fetch, connect?: string) {
  const live: { session: SteelSession; browser?: Browser }[] = [];
  const opened: string[] = [];
  return {
    /** Steel session ids this run started (for logs and tests). */
    sessions: () => opened.slice(),
    open(_caseId: string, onPage: (url: string) => void): BrowserSession {
      let page: Page | null = null;
      let entry: (typeof live)[number] | null = null;
      const get = async (): Promise<Page> => {
        if (page) return page;
        const session = await startSteel(apiKey, f, connect);
        entry = { session };
        live.push(entry);
        opened.push(session.id);
        const { chromium } = await import("playwright-core");
        const browser = await chromium.connectOverCDP(session.cdpUrl, { timeout: 30_000 });
        entry.browser = browser;
        const context = browser.contexts()[0] ?? (await browser.newContext());
        page = context.pages()[0] ?? (await context.newPage());
        return page;
      };
      const snapshot = async (p: Page) => {
        const text = await p.ariaSnapshot({ mode: "ai" } as never);
        const head = `Page: ${await p.title().catch(() => "")} (${p.url()})\nRefs look like [ref=e3]: pass e3 to fill or click.\n\n`;
        return (head + text).slice(0, SNAPSHOT_CHARS);
      };
      const ref = (r: string) => r.replace(/^@/, "").replace(/^\[?ref=/, "").replace(/\]$/, "");
      const settle = (p: Page) => p.waitForLoadState("domcontentloaded", { timeout: 15_000 }).catch(() => {});
      return {
        async open(url) {
          onPage(url);
          const p = await get();
          await p.goto(url, { waitUntil: "domcontentloaded", timeout: 45_000 });
          return snapshot(p);
        },
        snapshot: async () => snapshot(await get()),
        async fill(r, value) {
          const p = await get();
          await p.getByRef(ref(r)).fill(value, { timeout: 15_000 });
          return snapshot(p);
        },
        async click(r) {
          const p = await get();
          await p.getByRef(ref(r)).click({ timeout: 15_000 });
          await settle(p);
          return snapshot(p);
        },
        upload: async () => "Uploading files isn't possible from the cloud: the user's files stay on their Mac. Leave this step for when the Mac is on.",
        liveUrl: () => null,
        async close() {
          if (!entry) return;
          await entry.browser?.close().catch(() => {});
          await entry.session.release();
          page = null;
        },
      };
    },
    /** Ends every Steel session this run started, so none keeps billing. */
    async releaseAll() {
      await Promise.all(
        live.splice(0).map(async (e) => {
          await e.browser?.close().catch(() => {});
          await e.session.release();
        }),
      );
    },
  };
}
