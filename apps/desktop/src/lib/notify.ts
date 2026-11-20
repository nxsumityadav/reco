import { isPermissionGranted, requestPermission, sendNotification } from "@tauri-apps/plugin-notification";
import { isTauri } from "@/lib/native";
import type { AppState } from "@/lib/runner";

let allowed: boolean | null = null;
async function canNotify() {
  if (!isTauri) return false;
  if (allowed !== null) return allowed;
  try {
    allowed = (await isPermissionGranted()) || (await requestPermission()) === "granted";
  } catch {
    allowed = false;
  }
  return allowed;
}

/** Ask once, early, so the first real notification isn't lost to the permission prompt. */
export const prepareNotifications = () => void canNotify();

/**
 * macOS notifications for what needs the user: a new approval, question or browser handoff,
 * and a case marked resolved. Only while Reco's window isn't in front.
 */
export async function notifyChanges(prev: AppState | null, next: AppState) {
  if (!prev || document.hasFocus()) return;
  const seen = new Set(prev.approvals.map((a) => a.row.id));
  const title = (caseId: string) => next.cases.find((c) => c.id === caseId)?.title ?? "A case";
  const out: { title: string; body: string }[] = [];
  for (const a of next.approvals) {
    if (seen.has(a.row.id)) continue;
    const r = a.row as { type: string; title?: string; question?: string };
    const body = r.type === "question" ? (r.question ?? "Reco has a question") : r.type === "handoff" ? "Your turn in the browser" : (r.title ?? "Needs your OK");
    out.push({ title: title(a.caseId), body });
  }
  for (const c of next.cases) {
    const before = prev.cases.find((x) => x.id === c.id);
    if (before && before.status !== "resolved" && c.status === "resolved") out.push({ title: c.title, body: "Resolved" });
  }
  if (!out.length || !(await canNotify())) return;
  for (const n of out.slice(0, 3)) sendNotification(n);
}
