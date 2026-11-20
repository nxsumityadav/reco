/**
 * Which due cases the cloud takes this round. Pure, so it's easy to test; cloud_claim_case then
 * re-checks the parts that can race (lease, heartbeat, daily cap) atomically in the database.
 */
import type { DueRow } from "./db";

export interface PickRules {
  now: Date;
  /** The Mac counts as off once its heartbeat is older than this. */
  macStaleMinutes: number;
  /** Cloud runs per person per day (India's date), counting the ones picked now. */
  dailyRuns: number;
  /** Cases per person per round, so one person's backlog can't starve everyone else. */
  perUser: number;
  /** Cases per round in all. */
  max: number;
}

export const DEFAULT_RULES = {
  macStaleMinutes: Number(process.env.RECO_CLOUD_MAC_STALE_MINUTES) || 10,
  dailyRuns: Number(process.env.RECO_CLOUD_RUNS_PER_DAY) || 12,
  perUser: Number(process.env.RECO_CLOUD_CASES_PER_USER) || 2,
  max: Number(process.env.RECO_CLOUD_CASES_PER_TICK) || 10,
};

export type Skip = "mac_on" | "not_cloud" | "paused" | "leased" | "not_due" | "daily_cap";

/** Why a case is skipped this round, or null if the cloud may take it. */
export function skipReason(c: DueRow, r: Pick<PickRules, "now" | "macStaleMinutes" | "dailyRuns">): Skip | null {
  const now = r.now.getTime();
  if (c.leaseUntil && Date.parse(c.leaseUntil) > now) return "leased";
  if (!c.nextCheckAt || Date.parse(c.nextCheckAt) > now) return "not_due";
  // The Mac is on: it chases its own cases with its own Chrome.
  if (c.macSeenAt && now - Date.parse(c.macSeenAt) < r.macStaleMinutes * 60_000) return "mac_on";
  // Only Reco Cloud accounts (Reco's model); people on their own keys run on their Mac only.
  if (c.settings.modelsMode !== "cloud") return "not_cloud";
  if (c.settings.paused) return "paused";
  if (c.runsToday >= r.dailyRuns) return "daily_cap";
  return null;
}

/** The cases to claim this round: oldest due first, taking turns between people. */
export function pickDue(cands: DueRow[], rules: PickRules): DueRow[] {
  const ok = cands.filter((c) => !skipReason(c, rules)).sort((a, b) => Date.parse(a.nextCheckAt!) - Date.parse(b.nextCheckAt!));
  const byUser = new Map<string, DueRow[]>();
  for (const c of ok) byUser.set(c.userId, [...(byUser.get(c.userId) ?? []), c]);
  const out: DueRow[] = [];
  // Round-robin: everyone's oldest case first, then everyone's second, and so on.
  for (let round = 0; round < rules.perUser && out.length < rules.max; round++) {
    for (const list of byUser.values()) {
      const c = list[round];
      if (!c || out.length >= rules.max) continue;
      // The cap counts runs already made today plus the ones picked now.
      if (c.runsToday + round >= rules.dailyRuns) continue;
      out.push(c);
    }
  }
  return out;
}
