/**
 * The cloud copy of a person's cases (supabase/migrations/20261124000000_cloud_cases.sql), reached
 * over Supabase's REST API with plain fetch. The Mac uses the person's own session (RLS); the
 * Trigger.dev worker uses the service role and names the person (`user`).
 */
import type { BrandRecord } from "@reco/agent";
import type { CaseRow, Settings, ThreadRow } from "../store";
import type { TelegramState } from "../telegram";
import type { SavedThread } from "./checkpoint";

export interface RemoteFile {
  id: string;
  case_id: string;
  name: string;
  kind: string;
  origin: "you" | "reco";
  size: number;
  remote: string | null;
  /** Only for Reco's own drafts; the person's uploads never leave the Mac. */
  text: string | null;
  created_at: string;
}

export interface AuditEntry {
  id: number;
  source: "mac" | "cloud";
  line: Record<string, unknown>;
}

export interface CaseHead {
  id: string;
  rev: number;
  updatedBy: "mac" | "cloud";
  leaseUntil: string | null;
}

export interface RemoteCase extends CaseHead {
  data: CaseRow;
  rows: ThreadRow[];
  files: RemoteFile[];
  checkpoint: SavedThread | null;
  /** The last two days. */
  audit: AuditEntry[];
}

export interface PushInput {
  id: string;
  /** The rev this side last saw, null for a case it never synced. */
  baseRev: number | null;
  data: CaseRow;
  /** Rows that are new or changed since the last push. */
  rows: ThreadRow[];
  files: RemoteFile[];
  /** Left out when unchanged. */
  checkpoint?: SavedThread | null;
  audit: Record<string, unknown>[];
  /** The cloud run holding the lease, and whether to let it go. */
  leaseRun?: string;
  release?: boolean;
}

export type PushResult = { ok: true; rev: number } | { ok: false; reason: "conflict" | "leased" | "deleted"; rev: number };

export interface Account {
  macSeenAt: string | null;
  settings: Partial<Settings>;
  brands: BrandRecord[] | null;
  vaultFields: string[];
}

export interface MemoryRow {
  path: string;
  content: string;
}

/** One person's cloud copy. */
export interface CloudDb {
  heads(): Promise<CaseHead[]>;
  pull(id: string): Promise<RemoteCase | null>;
  push(p: PushInput): Promise<PushResult>;
  remove(id: string): Promise<void>;
  account(): Promise<Account | null>;
  /** The Mac's heartbeat with its settings (the worker passes mac: false and doesn't call it). */
  heartbeat(a: { settings: Partial<Settings>; brands: BrandRecord[] | null; vaultFields: string[] }): Promise<void>;
  memory(): Promise<MemoryRow[]>;
  putMemory(path: string, content: string, by: "agent" | "user"): Promise<void>;
  removeMemory(path: string): Promise<void>;
  /** Telegram, once the bot's webhook is Reco's: the chat link, and queued updates to handle. */
  telegramState(): Promise<(TelegramState & { bot?: string }) | null>;
  setTelegramState(s: TelegramState): Promise<void>;
  takeTelegram(by: "mac" | "cloud", limit?: number): Promise<{ id: number; data: unknown }[]>;
  /** The bot token. Service role only (the worker). */
  telegramToken(): Promise<string | null>;
  /** Gmail messages the mail watcher already handled (last few days), shared by both sides. */
  mailSeen(): Promise<string[]>;
  addMailSeen(ids: string[]): Promise<void>;
}

export interface DueRow {
  userId: string;
  id: string;
  nextCheckAt: string | null;
  rev: number;
  leaseUntil: string | null;
  macSeenAt: string | null;
  settings: Partial<Settings>;
  runsToday: number;
}

/** What only the worker (service role) can do. */
export interface WorkerDb {
  due(limit: number): Promise<DueRow[]>;
  /** Takes the lease; the case's rev, or null if it's no longer free, due, or the person is capped. */
  claim(c: { userId: string; id: string; run: string; leaseMinutes: number; macStaleMinutes: number; dailyRuns: number }): Promise<number | null>;
  finish(run: string, outcome: string, error?: string): Promise<void>;
  forUser(userId: string): CloudDb;
  /** People who need a session now: Mac off, with Telegram waiting or brand mail to watch. */
  sessionTargets(): Promise<{ userId: string; telegram: boolean }[]>;
  /** Locks the person and leases their open cases; the leased ids, or null if a session is on or the Mac is back. */
  sessionStart(userId: string, run: string, minutes: number, macStaleMinutes: number): Promise<string[] | null>;
  sessionEnd(userId: string, run: string, telegram?: TelegramState | null): Promise<void>;
}

export interface RestConfig {
  /** https://<ref>.supabase.co */
  url: string;
  /** The publishable key (Mac) or the secret key (worker). */
  apikey: string;
  /** The person's access token (Mac), or the secret key again (worker). */
  token: string;
  /** Whose rows: the person signed in (Mac), or the one the worker acts for. */
  userId: string;
  /** True for the worker: RPCs act for `userId` instead of the session's own user. */
  service?: boolean;
  fetch?: typeof fetch;
}

export class RestError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

function client(cfg: Omit<RestConfig, "userId">) {
  const f = cfg.fetch ?? fetch;
  const base = `${cfg.url.replace(/\/$/, "")}/rest/v1`;
  return async <T>(method: string, path: string, body?: unknown, prefer?: string): Promise<T> => {
    const res = await f(`${base}${path}`, {
      method,
      headers: {
        apikey: cfg.apikey,
        authorization: `Bearer ${cfg.token}`, // read per request: the Mac's token is refreshed hourly
        "content-type": "application/json",
        ...(prefer ? { prefer } : {}),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(30_000),
    });
    const text = await res.text();
    if (!res.ok) throw new RestError(res.status, `Reco Cloud sync: ${res.status} ${text.slice(0, 300)}`);
    return (text ? JSON.parse(text) : null) as T;
  };
}

const enc = encodeURIComponent;

export function restDb(cfg: RestConfig): CloudDb {
  const req = client(cfg);
  const u = `user_id=eq.${enc(cfg.userId)}`;
  const pUser = cfg.service ? cfg.userId : null;
  return {
    async heads() {
      const rows = await req<{ id: string; rev: number; updated_by: "mac" | "cloud"; lease_until: string | null }[]>(
        "GET",
        `/cloud_cases?select=id,rev,updated_by,lease_until&${u}`,
      );
      return rows.map((r) => ({ id: r.id, rev: Number(r.rev), updatedBy: r.updated_by, leaseUntil: r.lease_until }));
    },
    async pull(id) {
      const r = await req<(Omit<RemoteCase, "updatedBy" | "leaseUntil"> & { updated_by: "mac" | "cloud"; lease_until: string | null }) | null>(
        "POST",
        "/rpc/cloud_pull_case",
        { p_user: pUser, p_id: id },
      );
      if (!r) return null;
      return { ...r, rev: Number(r.rev), updatedBy: r.updated_by, leaseUntil: r.lease_until, audit: (r.audit ?? []).map((a) => ({ ...a, id: Number(a.id) })) };
    },
    async push(p) {
      const r = await req<{ ok: boolean; reason?: "conflict" | "leased" | "deleted"; rev: number }>("POST", "/rpc/cloud_push_case", {
        p_user: pUser,
        p_id: p.id,
        p_base_rev: p.baseRev,
        p_data: p.data,
        p_rows: p.rows.map((r) => ({ id: r.id, at: r.at, data: r })),
        p_files: p.files,
        p_checkpoint: p.checkpoint ?? null,
        p_audit: p.audit,
        p_lease_run: p.leaseRun ?? null,
        p_release: !!p.release,
      });
      return r.ok ? { ok: true, rev: Number(r.rev) } : { ok: false, reason: r.reason ?? "conflict", rev: Number(r.rev) };
    },
    async remove(id) {
      await req("DELETE", `/cloud_cases?${u}&id=eq.${enc(id)}`);
    },
    async account() {
      const rows = await req<{ mac_seen_at: string | null; settings: Partial<Settings>; brands: BrandRecord[] | null; vault_fields: string[] }[]>(
        "GET",
        `/cloud_accounts?select=mac_seen_at,settings,brands,vault_fields&${u}`,
      );
      const a = rows[0];
      return a ? { macSeenAt: a.mac_seen_at, settings: a.settings ?? {}, brands: a.brands, vaultFields: a.vault_fields ?? [] } : null;
    },
    async heartbeat(a) {
      await req("POST", "/rpc/cloud_heartbeat", { p_settings: a.settings, p_brands: a.brands, p_vault_fields: a.vaultFields, p_mac: true });
    },
    async memory() {
      return req<MemoryRow[]>("GET", `/memories?select=path,content&${u}`);
    },
    async putMemory(path, content, by) {
      await req("POST", "/memories?on_conflict=user_id,path", [{ user_id: cfg.userId, path, content, updated_by: by, updated_at: new Date().toISOString() }], "resolution=merge-duplicates");
    },
    async removeMemory(path) {
      await req("DELETE", `/memories?${u}&path=eq.${enc(path)}`);
    },
    async telegramState() {
      const rows = await req<{ bot_username: string | null; chat_id: number | null; chat_name: string | null; code: string | null; active_case: string | null; level: string | null }[]>(
        "GET",
        `/cloud_telegram?select=bot_username,chat_id,chat_name,code,active_case,level&${u}`,
      );
      const t = rows[0];
      return t
        ? { bot: t.bot_username ?? undefined, chatId: t.chat_id ?? undefined, chatName: t.chat_name ?? undefined, code: t.code ?? undefined, activeCase: t.active_case ?? undefined, level: (t.level as TelegramState["level"]) ?? undefined }
        : null;
    },
    async setTelegramState(t) {
      await req("PATCH", `/cloud_telegram?${u}`, { chat_id: t.chatId ?? null, chat_name: t.chatName ?? null, code: t.code ?? null, active_case: t.activeCase ?? null, level: t.level ?? null, updated_at: new Date().toISOString() });
    },
    async takeTelegram(by, limit = 20) {
      const rows = await req<{ id: number; data: unknown }[]>("POST", "/rpc/cloud_telegram_take", { p_user: pUser, p_by: by, p_limit: limit });
      return (rows ?? []).map((r) => ({ id: Number(r.id), data: r.data }));
    },
    async telegramToken() {
      return req<string | null>("POST", "/rpc/cloud_telegram_token", { p_user: cfg.userId });
    },
    async mailSeen() {
      const since = new Date(Date.now() - 4 * 86_400_000).toISOString();
      const rows = await req<{ message_id: string }[]>("GET", `/cloud_mail_seen?select=message_id&${u}&at=gte.${enc(since)}`);
      return rows.map((r) => r.message_id);
    },
    async addMailSeen(ids) {
      if (!ids.length) return;
      await req("POST", "/cloud_mail_seen?on_conflict=user_id,message_id", ids.map((message_id) => ({ user_id: cfg.userId, message_id })), "resolution=ignore-duplicates");
    },
  };
}

export function restWorkerDb(cfg: Omit<RestConfig, "userId" | "service">): WorkerDb {
  const req = client(cfg);
  return {
    async due(limit) {
      const rows = await req<
        { user_id: string; id: string; next_check_at: string | null; rev: number; lease_until: string | null; mac_seen_at: string | null; settings: Partial<Settings>; runs_today: number }[]
      >("POST", "/rpc/cloud_due_cases", { p_limit: limit });
      return rows.map((r) => ({
        userId: r.user_id,
        id: r.id,
        nextCheckAt: r.next_check_at,
        rev: Number(r.rev),
        leaseUntil: r.lease_until,
        macSeenAt: r.mac_seen_at,
        settings: r.settings ?? {},
        runsToday: Number(r.runs_today),
      }));
    },
    async claim(c) {
      const rev = await req<number | null>("POST", "/rpc/cloud_claim_case", {
        p_user: c.userId,
        p_id: c.id,
        p_run: c.run,
        p_lease_minutes: c.leaseMinutes,
        p_mac_stale_minutes: c.macStaleMinutes,
        p_daily_runs: c.dailyRuns,
      });
      return rev == null ? null : Number(rev);
    },
    async finish(run, outcome, error) {
      await req("POST", "/rpc/cloud_finish_run", { p_run: run, p_outcome: outcome, p_error: error ?? null });
    },
    forUser: (userId) => restDb({ ...cfg, userId, service: true }),
    async sessionTargets() {
      const rows = await req<{ user_id: string; telegram: boolean }[]>("POST", "/rpc/cloud_session_targets", {});
      return rows.map((r) => ({ userId: r.user_id, telegram: !!r.telegram }));
    },
    async sessionStart(userId, run, minutes, macStaleMinutes) {
      return req<string[] | null>("POST", "/rpc/cloud_session_start", { p_user: userId, p_run: run, p_minutes: minutes, p_mac_stale_minutes: macStaleMinutes });
    },
    async sessionEnd(userId, run, telegram) {
      await req("POST", "/rpc/cloud_session_end", { p_user: userId, p_run: run, p_state: telegram ?? null });
    },
  };
}

/** The Supabase user id (`sub`) in an access token. Not verified here: Supabase checks it on every request. */
export function userIdOf(token: string): string | null {
  try {
    const part = token.split(".")[1];
    const json = JSON.parse(Buffer.from(part.replace(/-/g, "+").replace(/_/g, "/"), "base64").toString("utf8")) as { sub?: string };
    return typeof json.sub === "string" ? json.sub : null;
  } catch {
    return null;
  }
}
