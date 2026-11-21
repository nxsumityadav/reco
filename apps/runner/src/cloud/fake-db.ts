/**
 * An in-memory stand-in for the cloud tables, for tests. Follows the rules of the SQL in
 * supabase/migrations/20261124000000_cloud_cases.sql: rev bumps on every write, a push against an
 * old rev is a conflict, only the lease holder writes while a lease is live, claims check the
 * heartbeat, the daily cap and the lease.
 */
import type { CaseRow, Settings, ThreadRow } from "../store";
import type { SavedThread } from "./checkpoint";
import type { Account, AuditEntry, CloudDb, DueRow, MemoryRow, PushInput, PushResult, RemoteCase, RemoteFile, WorkerDb } from "./db";

interface Row {
  data: CaseRow;
  rev: number;
  updatedBy: "mac" | "cloud";
  leaseUntil: number | null;
  leaseRun: string | null;
  rows: Map<string, ThreadRow>;
  files: Map<string, RemoteFile>;
  checkpoint: SavedThread | null;
}

export class FakeCloud {
  cases = new Map<string, Map<string, Row>>(); // user → case id → row
  accounts = new Map<string, Account>();
  memory = new Map<string, Map<string, string>>();
  audit: (AuditEntry & { user: string; caseId: string; at: number })[] = [];
  runs: { id: string; user: string; caseId: string; day: string; outcome?: string; error?: string }[] = [];
  telegram = new Map<string, { token: string; state: import("../telegram").TelegramState }>();
  updates: { id: number; user: string; data: Record<string, unknown>; hasFile: boolean; claimedBy: string | null }[] = [];
  mailSeenIds = new Map<string, Set<string>>();
  sessions = new Map<string, { run: string; until: number }>();
  /** Every push, as sent, for assertions (e.g. nothing secret went up). */
  pushes: { user: string; by: "mac" | "cloud"; input: PushInput }[] = [];
  now = () => Date.now();
  private auditId = 0;

  private userCases(user: string) {
    let m = this.cases.get(user);
    if (!m) this.cases.set(user, (m = new Map()));
    return m;
  }

  /** The person's view (the Mac) or the worker acting for them. */
  db(user: string, by: "mac" | "cloud" = "mac"): CloudDb {
    const self = this;
    const cases = () => this.userCases(user);
    return {
      async heads() {
        return [...cases().entries()].map(([id, r]) => ({ id, rev: r.rev, updatedBy: r.updatedBy, leaseUntil: r.leaseUntil && r.leaseUntil > self.now() ? new Date(r.leaseUntil).toISOString() : null }));
      },
      async pull(id) {
        const r = cases().get(id);
        if (!r) return null;
        return structuredClone({
          id,
          rev: r.rev,
          updatedBy: r.updatedBy,
          leaseUntil: r.leaseUntil ? new Date(r.leaseUntil).toISOString() : null,
          data: r.data,
          rows: [...r.rows.values()].sort((a, b) => a.at.localeCompare(b.at) || a.id.localeCompare(b.id)),
          files: [...r.files.values()],
          checkpoint: r.checkpoint,
          audit: self.audit.filter((a) => a.user === user && a.caseId === id && a.at > self.now() - 2 * 86_400_000).map(({ id: aid, source, line }) => ({ id: aid, source, line })),
        } satisfies RemoteCase);
      },
      async push(p): Promise<PushResult> {
        p = structuredClone(p);
        self.pushes.push({ user, by, input: p });
        const cur = cases().get(p.id);
        if (cur) {
          if (cur.leaseUntil && cur.leaseUntil > self.now() && cur.leaseRun !== (p.leaseRun ?? null)) return { ok: false, reason: "leased", rev: cur.rev };
          if (p.baseRev !== cur.rev) return { ok: false, reason: "conflict", rev: cur.rev };
          cur.data = p.data;
          cur.rev++;
          cur.updatedBy = by;
          if (p.release && cur.leaseRun === p.leaseRun) {
            cur.leaseUntil = null;
            cur.leaseRun = null;
          }
        } else {
          if (p.baseRev != null) return { ok: false, reason: "deleted", rev: 0 };
          cases().set(p.id, { data: p.data, rev: 1, updatedBy: by, leaseUntil: null, leaseRun: null, rows: new Map(), files: new Map(), checkpoint: null });
        }
        const row = cases().get(p.id)!;
        for (const r of p.rows) row.rows.set(r.id, r);
        for (const f of p.files) row.files.set(f.id, { ...f, text: f.origin === "reco" ? f.text : null });
        if (p.checkpoint !== undefined && p.checkpoint !== null) row.checkpoint = p.checkpoint;
        for (const line of p.audit) self.audit.push({ id: ++self.auditId, source: by, line, user, caseId: p.id, at: Date.parse(String(line.at ?? "")) || self.now() });
        return { ok: true, rev: row.rev };
      },
      async remove(id) {
        cases().delete(id);
      },
      async account() {
        return structuredClone(self.accounts.get(user) ?? null);
      },
      async heartbeat(a) {
        self.accounts.set(user, structuredClone({ macSeenAt: new Date(self.now()).toISOString(), settings: a.settings, brands: a.brands, vaultFields: a.vaultFields }));
      },
      async memory(): Promise<MemoryRow[]> {
        return [...(self.memory.get(user) ?? new Map()).entries()].map(([path, content]) => ({ path, content }));
      },
      async putMemory(path, content) {
        if (!self.memory.has(user)) self.memory.set(user, new Map());
        self.memory.get(user)!.set(path, content);
      },
      async removeMemory(path) {
        self.memory.get(user)?.delete(path);
      },
      async telegramState() {
        const t = self.telegram.get(user);
        return t ? structuredClone(t.state) : null;
      },
      async setTelegramState(s) {
        const t = self.telegram.get(user);
        if (t) t.state = structuredClone(s);
      },
      async takeTelegram(byWho, limit = 20) {
        if (byWho === "mac" && (self.sessions.get(user)?.until ?? 0) > self.now()) return [];
        const out = self.updates.filter((u) => u.user === user && !u.claimedBy && (byWho === "mac" || !u.hasFile)).slice(0, limit);
        for (const u of out) u.claimedBy = byWho;
        return out.map((u) => ({ id: u.id, data: structuredClone(u.data) }));
      },
      async telegramToken() {
        return self.telegram.get(user)?.token ?? null;
      },
      async mailSeen() {
        return [...(self.mailSeenIds.get(user) ?? [])];
      },
      async addMailSeen(ids) {
        const set = self.mailSeenIds.get(user) ?? new Set<string>();
        ids.forEach((i) => set.add(i));
        self.mailSeenIds.set(user, set);
      },
    };
  }

  /** A Telegram update arriving through the webhook. */
  queueTelegram(user: string, data: Record<string, unknown>) {
    const msg = data.message as { document?: unknown; photo?: unknown[] } | undefined;
    this.updates.push({ id: this.updates.length + 1, user, data, hasFile: !!(msg?.document || msg?.photo?.length), claimedBy: null });
  }

  worker(): WorkerDb {
    const today = () => new Date(this.now() + 5.5 * 3600_000).toISOString().slice(0, 10);
    const runsToday = (user: string) => this.runs.filter((r) => r.user === user && r.day === today()).length;
    return {
      due: async (limit) => {
        const out: DueRow[] = [];
        for (const [user, m] of this.cases) {
          const acc = this.accounts.get(user);
          if (!acc) continue;
          for (const [id, r] of m) {
            const d = r.data;
            if (d.status !== "waiting" || d.paused || d.waitForMac || !d.nextCheckAt || Date.parse(d.nextCheckAt) > this.now()) continue;
            if (r.leaseUntil && r.leaseUntil > this.now()) continue;
            out.push({ userId: user, id, nextCheckAt: d.nextCheckAt, rev: r.rev, leaseUntil: null, macSeenAt: acc.macSeenAt, settings: acc.settings as Partial<Settings>, runsToday: runsToday(user) });
          }
        }
        return out.sort((a, b) => a.nextCheckAt!.localeCompare(b.nextCheckAt!)).slice(0, limit);
      },
      claim: async (c) => {
        const acc = this.accounts.get(c.userId);
        if (acc?.macSeenAt && Date.parse(acc.macSeenAt) > this.now() - c.macStaleMinutes * 60_000) return null;
        if (runsToday(c.userId) >= c.dailyRuns) return null;
        const r = this.cases.get(c.userId)?.get(c.id);
        const d = r?.data;
        if (!r || !d || d.status !== "waiting" || d.paused || d.waitForMac || !d.nextCheckAt || Date.parse(d.nextCheckAt) > this.now()) return null;
        if (r.leaseUntil && r.leaseUntil > this.now()) return null;
        r.leaseUntil = this.now() + c.leaseMinutes * 60_000;
        r.leaseRun = c.run;
        this.runs.push({ id: c.run, user: c.userId, caseId: c.id, day: today() });
        return r.rev;
      },
      finish: async (run, outcome, error) => {
        const x = this.runs.find((r) => r.id === run);
        if (x) Object.assign(x, { outcome, error });
        for (const m of this.cases.values())
          for (const r of m.values())
            if (r.leaseRun === run) {
              r.leaseUntil = null;
              r.leaseRun = null;
            }
      },
      forUser: (user) => this.db(user, "cloud"),
      sessionTargets: async () => {
        const out: { userId: string; telegram: boolean }[] = [];
        for (const [user, a] of this.accounts) {
          if (a.settings.modelsMode !== "cloud" || a.settings.paused) continue;
          if (a.macSeenAt && Date.parse(a.macSeenAt) > this.now() - 10 * 60_000) continue;
          if ((this.sessions.get(user)?.until ?? 0) > this.now()) continue;
          const telegram = this.updates.some((u) => u.user === user && !u.claimedBy && !u.hasFile);
          const watch = [...(this.cases.get(user)?.values() ?? [])].some((r) => r.data.status !== "resolved" && !r.data.paused && (r.data.allowedDomains.length || r.data.allowedRecipients.length));
          if (telegram || watch) out.push({ userId: user, telegram });
        }
        return out;
      },
      sessionStart: async (user, run, minutes, stale) => {
        const a = this.accounts.get(user);
        if (!a || (this.sessions.get(user)?.until ?? 0) > this.now()) return null;
        if (a.macSeenAt && Date.parse(a.macSeenAt) > this.now() - stale * 60_000) return null;
        this.sessions.set(user, { run, until: this.now() + minutes * 60_000 });
        const ids: string[] = [];
        for (const [id, r] of this.cases.get(user) ?? []) {
          if (r.data.status === "resolved" || (r.leaseUntil && r.leaseUntil > this.now())) continue;
          r.leaseUntil = this.now() + minutes * 60_000;
          r.leaseRun = run;
          ids.push(id);
        }
        return ids;
      },
      sessionEnd: async (user, run, telegram) => {
        for (const r of this.cases.get(user)?.values() ?? [])
          if (r.leaseRun === run) {
            r.leaseUntil = null;
            r.leaseRun = null;
          }
        if (this.sessions.get(user)?.run === run) this.sessions.delete(user);
        const t = this.telegram.get(user);
        if (t && telegram) t.state = structuredClone(telegram);
      },
    };
  }

  /** The case as the cloud holds it (for assertions). */
  get(user: string, id: string) {
    return this.cases.get(user)?.get(id);
  }
}
