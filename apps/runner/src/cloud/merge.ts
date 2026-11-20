/**
 * When the Mac and the cloud both changed a case (the Mac was on but offline while a cloud run
 * worked it), keep everything: every thread row from both sides, the newer case record (with the
 * approved recipients and sites of both), and the agent state that goes with the newer record.
 */
import { createHash } from "node:crypto";
import type { CaseRow, ThreadRow } from "../store";
import type { SavedThread } from "./checkpoint";

export interface CaseCopy {
  data: CaseRow;
  rows: ThreadRow[];
  checkpoint: SavedThread | null;
}

export function mergeCase(local: CaseCopy, remote: CaseCopy): CaseCopy & { winner: "local" | "remote" } {
  const winner = remote.data.updatedAt > local.data.updatedAt ? "remote" : "local";
  const [win, lose] = winner === "remote" ? [remote, local] : [local, remote];
  const union = (a: string[] = [], b: string[] = []) => [...new Set([...a, ...b])];

  const byId = new Map<string, ThreadRow>();
  for (const r of lose.rows) byId.set(r.id, r);
  for (const r of win.rows) byId.set(r.id, r);
  // Keep each side's own order, and interleave by time.
  const order = new Map<string, number>();
  [...local.rows, ...remote.rows].forEach((r, i) => order.has(r.id) || order.set(r.id, i));
  const rows = [...byId.values()].sort((a, b) => a.at.localeCompare(b.at) || order.get(a.id)! - order.get(b.id)!);

  return {
    winner,
    data: {
      ...win.data,
      allowedRecipients: union(win.data.allowedRecipients, lose.data.allowedRecipients),
      allowedDomains: union(win.data.allowedDomains, lose.data.allowedDomains),
    },
    rows,
    checkpoint: win.checkpoint ?? lose.checkpoint,
  };
}

/** A short fingerprint of any JSON value, to tell what changed since the last sync. */
export function fingerprint(v: unknown): string {
  return createHash("sha1").update(JSON.stringify(v) ?? "").digest("base64url").slice(0, 16);
}
