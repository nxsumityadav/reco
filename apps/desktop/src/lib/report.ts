import { toast } from "sonner";
import { openExternal, SUPPORT_EMAIL } from "@/lib/native";

/**
 * Crash and problem reports. Errors are kept in memory (never case content, never keys), and the
 * user sends a report by email with one click. Nothing leaves the Mac without that click.
 */

declare const __APP_VERSION__: string;
const KEY = "reco.crashReports";
const errors: { at: string; message: string; where: string }[] = [];

export function crashReportsEnabled() {
  try {
    return localStorage.getItem(KEY) !== "off";
  } catch {
    return true;
  }
}

export function setCrashReports(on: boolean) {
  try {
    localStorage.setItem(KEY, on ? "on" : "off");
  } catch {
    /* ignore */
  }
}

// Strip anything that looks like a key, token, email or long number before it goes in a report.
function scrub(s: string) {
  return s
    .replace(/\b(sk|ak|pk|tf|fc)[-_][A-Za-z0-9_-]{8,}\b/g, "[key]")
    .replace(/\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g, "[email]")
    .replace(/token=[A-Za-z0-9]+/g, "token=[hidden]")
    .replace(/\b\d{7,}\b/g, "[number]")
    .slice(0, 400);
}

export function recordError(message: string, where: string) {
  errors.push({ at: new Date().toISOString(), message: scrub(message), where });
  if (errors.length > 20) errors.shift();
}

export async function sendReport(note = "") {
  const lines = [
    note ? `What happened: ${note}` : "",
    `App: Reco ${__APP_VERSION__}`,
    `System: ${navigator.userAgent}`,
    `Time: ${new Date().toISOString()}`,
    "",
    "Recent errors:",
    ...(errors.length ? errors.map((e) => `- ${e.at} [${e.where}] ${e.message}`) : ["- none recorded"]),
  ].filter((l, i) => l !== "" || i === 4);
  const body = encodeURIComponent(lines.join("\n")).slice(0, 1800);
  await openExternal(`mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent("Reco problem report")}&body=${body}`);
}

let installed = false;
/** Catch unexpected errors and offer to send a report. */
export function installCrashReporter() {
  if (installed) return;
  installed = true;
  const offer = (message: string, where: string) => {
    recordError(message, where);
    if (!crashReportsEnabled()) return;
    toast.error("Something went wrong", { description: "Send a report so it can be fixed.", action: { label: "Send report", onClick: () => void sendReport() } });
  };
  window.addEventListener("error", (e) => offer(e.message || String(e.error), "app"));
  window.addEventListener("unhandledrejection", (e) => {
    const m = e.reason instanceof Error ? e.reason.message : String(e.reason);
    // Network blips to the local runner are retried elsewhere; don't nag for those.
    if (/Failed to fetch|NetworkError|Load failed/.test(m)) return recordError(m, "network");
    offer(m, "app");
  });
}
