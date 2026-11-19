import { execFile } from "node:child_process";
import { existsSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import type { BrowserSession } from "@reco/agent";

const CANDIDATES = ["/opt/homebrew/bin/agent-browser", "/usr/local/bin/agent-browser", `${process.env.HOME}/.local/bin/agent-browser`];

export function findAgentBrowser(): string | null {
  return CANDIDATES.find((p) => existsSync(p)) ?? null;
}

function run(bin: string, args: string[], timeoutMs = 45_000): Promise<string> {
  return new Promise((resolve, reject) => {
    execFile(bin, args, { timeout: timeoutMs, maxBuffer: 8 * 1024 * 1024 }, (err, stdout, stderr) => {
      if (err) reject(new Error((stderr || err.message).toString().trim().slice(0, 400)));
      else resolve(stdout.toString());
    });
  });
}

/**
 * A browser session on this Mac, driven through agent-browser. One isolated session per case,
 * shown in a real Chrome window (headed) so the user can watch and take over.
 */
export function localBrowser(caseId: string, shotsDir: string, onShot: (file: string, url: string) => void): BrowserSession {
  const bin = findAgentBrowser();
  if (!bin) throw new Error("agent-browser isn't installed. Run: brew install agent-browser && agent-browser install");
  const session = `reco-${caseId.replace(/[^a-zA-Z0-9-]/g, "").slice(0, 24)}`;
  const base = ["--session", session, "--headed"];
  let current = "";
  mkdirSync(shotsDir, { recursive: true });

  const shot = async () => {
    const file = join(shotsDir, `${caseId}.png`);
    try {
      await run(bin, [...base, "screenshot", file], 20_000);
      onShot(file, current);
    } catch {
      /* a missing screenshot never fails the step */
    }
  };
  const snapshot = async () => {
    const out = await run(bin, [...base, "snapshot", "-i"]);
    await shot();
    return out.slice(0, 12_000);
  };

  return {
    async open(url) {
      current = url;
      await run(bin, [...base, "open", url]);
      return snapshot();
    },
    snapshot,
    async fill(ref, value) {
      await run(bin, [...base, "fill", ref, value]);
      return snapshot();
    },
    async click(ref) {
      await run(bin, [...base, "click", ref]);
      return snapshot();
    },
    async upload(ref, path) {
      await run(bin, [...base, "upload", ref, path]);
      return snapshot();
    },
    liveUrl: () => null,
    async close() {
      await run(bin, [...base, "close"]).catch(() => {});
    },
  };
}
