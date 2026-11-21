import { execFile } from "node:child_process";
import { existsSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import type { BrowserSession } from "@reco/agent";

const CANDIDATES = ["/opt/homebrew/bin/agent-browser", "/usr/local/bin/agent-browser", `${process.env.HOME}/.local/bin/agent-browser`];

export function findAgentBrowser(): string | null {
  return CANDIDATES.find((p) => existsSync(p)) ?? null;
}

/** Connect links and keys never reach the agent, the log or the screen. */
export const redact = (t: string) =>
  t.replace(/wss?:\/\/\S+/g, "(cloud browser)").replace(/\b(token|apiKey|api_key|key)=[^&\s"]+/gi, "$1=…").replace(/^✗\s*/, "");

function run(bin: string, args: string[], timeoutMs = 45_000): Promise<string> {
  // The npm package's launcher is a Node script (the cloud worker); the Mac's is a native binary.
  const [file, argv] = bin.endsWith(".js") ? [process.execPath, [bin, ...args]] : [bin, args];
  return new Promise((resolve, reject) => {
    execFile(file, argv, { timeout: timeoutMs, maxBuffer: 8 * 1024 * 1024 }, (err, stdout, stderr) => {
      // Never the command line: it holds the cloud browser's private connect link.
      if (err) reject(new Error(redact(stderr.toString().trim() || stdout.toString().trim() || (err.killed ? "The browser took too long to answer." : "The browser stopped responding.")).slice(0, 400)));
      else resolve(stdout.toString());
    });
  });
}

/**
 * One Chrome for all of Reco, on this Mac, driven through agent-browser. Each case works in its own
 * labelled tab, so many cases never open many browser windows. All commands go through one queue:
 * switch to the case's tab, then act, so two cases can't type into each other's pages.
 */
const SESSION = process.env.RECO_BROWSER_SESSION ?? "reco";
const base = ["--session", SESSION, ...(process.env.RECO_BROWSER_HEADLESS ? [] : ["--headed"])];
let queue: Promise<unknown> = Promise.resolve();
function exclusive<T>(fn: () => Promise<T>): Promise<T> {
  const p = queue.then(fn, fn);
  queue = p.catch(() => {});
  return p;
}

const labelOf = (caseId: string) => `case-${caseId.replace(/[^a-zA-Z0-9]/g, "").slice(0, 24)}`;
const opened = new Set<string>();

/** Switch to the case's tab, opening it the first time. */
async function useTab(bin: string, caseId: string) {
  const label = labelOf(caseId);
  if (opened.has(label)) {
    try {
      await run(bin, [...base, "tab", label], 15_000);
      return;
    } catch {
      opened.delete(label); // closed by the user: open it again
    }
  }
  await run(bin, [...base, "tab", "new", "--label", label], 30_000).catch(async () => {
    // The label may survive from an earlier run of the runner: just switch to it.
    await run(bin, [...base, "tab", label], 15_000);
  });
  opened.add(label);
}

async function screenshot(bin: string, caseId: string, shotsDir: string) {
  const file = join(shotsDir, `${caseId}.png`);
  await run(bin, [...base, "screenshot", file], 20_000);
  return file;
}

/** A fresh picture of the case's tab, for the Browser panel's Refresh. */
export function refreshShot(caseId: string, shotsDir: string) {
  const bin = findAgentBrowser();
  if (!bin) return Promise.reject(new Error("agent-browser isn't installed"));
  return exclusive(async () => {
    await useTab(bin, caseId);
    return screenshot(bin, caseId, shotsDir);
  });
}

/**
 * Type one of the user's details into whatever field has focus in the case's tab. The value comes
 * straight from the vault and is never shown to the model.
 */
/**
 * What the agent sees of a page: its address and title, the interactive snapshot (refs to act on),
 * and, after opening, clicking or submitting, the start of its visible text. A snapshot of controls
 * alone can't show a confirmation ("Thanks, request #123") or an error, so without the text the agent
 * can't tell a submit worked and tries again.
 *
 * Forms embedded from another site (Typeform, HubSpot, Tally, Google Forms…) live in iframes that a
 * snapshot can't reach: they're listed so the agent can open the form directly.
 */
const PAGE =
  "JSON.stringify({ u: location.href, t: document.title, x: (document.body ? document.body.innerText : '').replace(/[ \\t]+/g, ' ').replace(/\\n\\s*\\n+/g, '\\n').trim().slice(0, 1500), " +
  "f: [...document.querySelectorAll('iframe')].map(f => f.src).filter(s => /^https?:/.test(s) && !/(youtube|vimeo|google\\.com\\/maps|recaptcha|stripe|intercom|doubleclick|googletagmanager)/.test(s)).slice(0, 5) })";
async function pageView(bin: string, args: string[], snap: string, withText: boolean): Promise<string> {
  let p: { u: string; t: string; x: string; f: string[] } | null = null;
  try {
    const out = await run(bin, [...args, "eval", PAGE], 10_000);
    p = JSON.parse(JSON.parse(out.trim()));
  } catch {
    /* the snapshot alone still works */
  }
  if (!p) return snap.slice(0, 12_000);
  const parts = [`Page: ${p.t || "(no title)"} — ${p.u}`, snap.trim() ? snap.slice(0, 10_000) : "(no buttons, links or fields on this page)"];
  if (withText && p.x) parts.push(`Text on the page (start):\n${p.x}`);
  if (p.f?.length) parts.push(`This page embeds content from other sites in frames the snapshot can't see into. If the form you need isn't above, open it directly:\n${p.f.map((u) => `- ${u}`).join("\n")}`);
  return parts.join("\n\n");
}

/** In a page: is a field selected (input, text area, editable area, or a field inside an iframe)? */
const EDITABLE =
  "(() => { const e = document.activeElement; if (!e || e === document.body || e === document.documentElement) return 'none'; " +
  "const t = e.tagName; return t === 'INPUT' || t === 'TEXTAREA' || t === 'SELECT' || t === 'IFRAME' || e.isContentEditable ? 'field' : 'none'; })()";

/**
 * The tab where the person selected a field. Brand sites often open their form in a new tab, so
 * this isn't always the case's own tab: look at the tab in front first, then the case's tab, then
 * the rest (newest first).
 */
async function tabWithField(bin: string, caseId: string): Promise<string | null> {
  const list = await run(bin, [...base, "tab", "list"], 15_000);
  const tabs = [...list.matchAll(/^(→)?\s*\[(t\d+)\]\s*(\S*)/gm)].map((m) => ({ id: m[2], front: !!m[1], label: m[3] }));
  const label = labelOf(caseId);
  const order = [
    ...tabs.filter((t) => t.front),
    ...tabs.filter((t) => !t.front && t.label === label),
    ...tabs.filter((t) => !t.front && t.label !== label).reverse(),
  ];
  for (const t of order) {
    await run(bin, [...base, "tab", t.id], 15_000);
    const out = await run(bin, [...base, "eval", EDITABLE], 10_000).catch(() => "");
    if (/field/.test(out)) return t.id;
  }
  return null;
}

/**
 * Type one of the user's details into the field they selected in Reco's Chrome. The value comes
 * straight from the vault and is never shown to the model.
 */
export function typeIntoFocused(caseId: string, value: string, shotsDir: string) {
  const bin = findAgentBrowser();
  if (!bin) return Promise.reject(new Error("agent-browser isn't installed"));
  return exclusive(async () => {
    const tab = await tabWithField(bin, caseId);
    if (!tab) throw new Error("Click the field in Chrome first, then tap the detail to type into it.");
    await run(bin, [...base, "keyboard", "type", value], 20_000);
    return screenshot(bin, caseId, shotsDir).catch(() => null);
  });
}

export function localBrowser(caseId: string, shotsDir: string, onShot: (file: string, url: string) => void): BrowserSession {
  const bin = findAgentBrowser();
  if (!bin) throw new Error("agent-browser isn't installed. Run: brew install agent-browser && agent-browser install");
  let current = "";
  mkdirSync(shotsDir, { recursive: true });

  const shot = async () => {
    try {
      const file = await screenshot(bin, caseId, shotsDir);
      onShot(file, current);
    } catch {
      /* a missing screenshot never fails the step */
    }
  };
  // Every step: own the browser, switch to this case's tab, act, then snapshot.
  const step = (args: string[]) =>
    exclusive(async () => {
      await useTab(bin, caseId);
      if (args.length) await run(bin, [...base, ...args]);
      const out = await pageView(bin, base, await run(bin, [...base, "snapshot", "-i"]), args[0] !== "fill");
      await shot();
      return out;
    });

  return {
    async open(url) {
      current = url;
      return step(["open", url]);
    },
    snapshot: () => step([]),
    fill: (ref, value) => step(["fill", ref, value]),
    click: (ref) => step(["click", ref]),
    upload: (ref, path) => step(["upload", ref, path]),
    liveUrl: () => null,
    async close() {
      // Close only this case's tab; the shared browser stays for other cases.
      await exclusive(() => run(bin, [...base, "tab", "close", labelOf(caseId)]).catch(() => "")).catch(() => {});
      opened.delete(labelOf(caseId));
    },
  };
}

/**
 * A Steel browser driven from the Mac (Settings → Connectors → Browser: Steel), with the same
 * agent-browser over CDP, so the agent sees the same snapshots and refs as with Chrome. The cloud
 * worker drives Steel with playwright-core instead (cloud/steel.ts): no native binary there.
 */
/** A cloud browser session, plus what the Browser panel needs from it. */
export interface CdpBrowser extends BrowserSession {
  /** A picture of the page in front, for the panel's live view. */
  shot(file: string): Promise<void>;
  /** Type into the field the person selected (from the panel), in whichever tab has it. */
  typeFocused(value: string): Promise<boolean>;
  /** The person's click or scroll on the panel's picture; x and y are fractions of the page. */
  pointer(e: { x: number; y: number; dy?: number }): Promise<void>;
  /** The person typing in the panel: text, or one key such as Enter, Backspace or Tab. */
  keys(e: { text?: string; key?: string }): Promise<void>;
  /** True once the browser can't be reached (Steel ended it): start a new one. */
  readonly dead: boolean;
}

export function cdpBrowser(o: { bin: string; cdpUrl: string; session: string; live?: string; onPage?: (url: string) => void; onClose?: () => Promise<void> }): CdpBrowser {
  const args = ["--session", o.session, "--cdp", o.cdpUrl];
  let q: Promise<unknown> = Promise.resolve();
  let dead = false;
  let closed = false;
  const lost = (e: unknown) => {
    if (/websocket|CDP|ECONNREFUSED|ECONNRESET|closed|disconnected|not connected|Target.*closed|404|410|stopped responding/i.test(String((e as Error)?.message ?? e))) dead = true;
    throw e;
  };
  const step = (cmd: string[]) => {
    const p = q.then(async () => {
      if (cmd.length) await run(o.bin, [...args, ...cmd], 60_000);
      return pageView(o.bin, args, await run(o.bin, [...args, "snapshot", "-i"], 60_000), cmd[0] !== "fill");
    });
    q = p.catch(() => {});
    return p.catch(lost);
  };
  // One picture at a time; callers share the one in flight.
  let shooting: Promise<void> | null = null;
  return {
    async open(url) {
      o.onPage?.(url);
      return step(["open", url]);
    },
    snapshot: () => step([]),
    fill: (ref, value) => step(["fill", ref, value]),
    click: (ref) => step(["click", ref]),
    upload: async () => "Uploading files isn't possible from the cloud: the user's files stay on their Mac. Leave this step for when the Mac is on.",
    liveUrl: () => o.live ?? null,
    shot(file) {
      shooting ??= run(o.bin, [...args, "screenshot", file], 20_000)
        .then(() => undefined)
        .catch(lost)
        .finally(() => (shooting = null));
      return shooting;
    },
    typeFocused(value) {
      const p = q.then(async () => {
        const list = await run(o.bin, [...args, "tab", "list"], 15_000);
        const tabs = [...list.matchAll(/^(→)?\s*\[(t\d+)\]/gm)].map((m) => ({ id: m[2], front: !!m[1] }));
        for (const t of [...tabs.filter((t) => t.front), ...tabs.filter((t) => !t.front).reverse()]) {
          if (!t.front) await run(o.bin, [...args, "tab", t.id], 15_000);
          const out = await run(o.bin, [...args, "eval", EDITABLE], 10_000).catch(() => "");
          if (/field/.test(out)) {
            await run(o.bin, [...args, "keyboard", "type", value], 20_000);
            return true;
          }
        }
        return false;
      });
      q = p.catch(() => {});
      return p.catch(lost);
    },
    pointer(e) {
      const p = q.then(async () => {
        const size = await run(o.bin, [...args, "eval", "JSON.stringify([innerWidth, innerHeight])"], 10_000);
        const [w, h] = JSON.parse(JSON.parse(size.trim())) as [number, number];
        const x = Math.round(Math.min(Math.max(e.x, 0), 1) * w);
        const y = Math.round(Math.min(Math.max(e.y, 0), 1) * h);
        await run(o.bin, [...args, "mouse", "move", String(x), String(y)], 10_000);
        if (e.dy) await run(o.bin, [...args, "mouse", "wheel", String(Math.round(e.dy))], 10_000);
        else {
          await run(o.bin, [...args, "mouse", "down"], 10_000);
          await run(o.bin, [...args, "mouse", "up"], 10_000);
        }
      });
      q = p.catch(() => {});
      return p.catch(lost);
    },
    keys(e) {
      const p = q.then(async () => {
        if (e.text) await run(o.bin, [...args, "keyboard", "type", e.text], 20_000);
        if (e.key) await run(o.bin, [...args, "press", e.key], 10_000);
      });
      q = p.catch(() => {});
      return p.catch(lost);
    },
    get dead() {
      return dead;
    },
    async close() {
      if (closed) return;
      closed = true;
      await run(o.bin, [...args, "close"], 15_000).catch(() => "");
      await o.onClose?.();
    },
  };
}
