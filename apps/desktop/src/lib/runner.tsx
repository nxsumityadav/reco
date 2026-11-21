// Client for the local runner (apps/runner): the real cases, threads, files and memory.
import { invoke } from "@tauri-apps/api/core";
import { notifyChanges, prepareNotifications } from "@/lib/notify";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { isTauri } from "@/lib/native";

export type CaseStatus = "working" | "needs_you" | "waiting" | "resolved";
export type Kind = "Warranty" | "Refund" | "Cancellation" | "Replacement" | "Other";

export interface CaseRow {
  id: string;
  title: string;
  brand: string;
  kind: Kind;
  status: CaseStatus;
  stage: number;
  orderRef?: string;
  goal?: string;
  amount?: string;
  nextCheckAt?: string;
  allowedRecipients: string[];
  allowedDomains: string[];
  model?: string;
  paused?: boolean;
  running?: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface Source {
  title: string;
  excerpt?: string;
  url?: string;
}

export interface ToolStep {
  kind: string;
  label: string;
  detail?: string;
  secs?: number;
  running?: boolean;
}

export type Channel = "email" | "x" | "linkedin" | "reddit" | "browser" | "other";

export type Row = { id: string; at: string } & (
  | { type: "user"; text: string; fileIds?: string[]; delivery?: "queued" | "seen" }
  | { type: "agent"; text: string; sources?: Source[] }
  | { type: "tools"; title: string; steps: ToolStep[] }
  | { type: "agents"; helpers: { title?: string; task: string; status: "running" | "done" | "failed"; tools: number; secs?: number; finding?: string }[] }
  | { type: "question"; question: string; why?: string; options: string[]; acceptFiles?: boolean; answer?: string; status: "pending" | "answered" | "skipped" }
  | { type: "approval"; tool: string; channel: Channel; title: string; args: Record<string, unknown>; reason: string; status: "pending" | "approved" | "declined" }
  | { type: "artifact"; fileId: string; name: string; caption?: string }
  | { type: "browser"; site: string; status: "live" | "paused" | "done"; steps: { label: string; done: boolean }[]; live?: string; steel?: { id: string; key: string } }
  | { type: "handoff"; reason: string; status: "pending" | "done" }
  | {
      type: "plan";
      title: string;
      plan?: string;
      steps?: string[];
      progress?: ("todo" | "doing" | "done" | "skipped" | "yours")[];
      /** Stopped at the user's word ("stop", "I'll do this myself") until they write again. */
      held?: string;
      note?: string;
      status: "pending" | "approved" | "changes";
    }
  | { type: "connect"; toolkit: string; reason: string; status: "pending" | "connected" | "skipped" }
  | { type: "notice"; tone: "info" | "error"; text: string }
);

export interface FileMeta {
  id: string;
  caseId: string;
  name: string;
  kind: "pdf" | "image" | "email" | "post" | "form" | "doc";
  origin: "you" | "reco";
  size: number;
  createdAt: string;
}

export interface Settings {
  mode: "ask" | "auto_private" | "auto";
  paused: boolean;
  memoryAuto: boolean;
  profile: { name: string; email: string; city: string; state: string };
  prefs: Prefs;
  onboarded: boolean;
  keysMode?: "cloud" | "own";
  browserMode?: "chrome" | "steel";
  modelsMode?: "cloud" | "own";
}

export interface Prefs {
  tone: "polite" | "firm" | "very_firm";
  language: string;
  shops: string[];
  publicPosts: boolean;
}

export interface RunnerStatus {
  models: { provider: string; model: string; label: string }[];
  services: Record<string, boolean>;
  vault: string[];
  browser: "local" | null;
  search: string;
  /** Today's AI use: tokens, and ₹ at Sarvam's prices (0 for other providers). */
  usage?: { input: number; cached: number; output: number; inr: number; calls: number };
}

export interface TelegramStatus {
  configured: boolean;
  bot?: string | null;
  botName?: string | null;
  level?: "all" | "needs_me";
  chat?: string | null;
  code?: string | null;
  error?: string | null;
}

export interface StorageConfig {
  provider: "b2" | "r2" | "s3";
  endpoint: string;
  bucket: string;
  keyId: string;
  secret: string;
  prefix?: string;
}
export interface StorageStatus {
  configured: boolean;
  provider: StorageConfig["provider"] | null;
  bucket: string | null;
  synced: number;
  total: number;
  error: string | null;
  usedBytes: number;
  limits: { fileMb: number; storageMb: number; filesPerCase: number; activeCases: number };
}

export interface UsageTotals {
  input: number;
  cached: number;
  output: number;
  inr: number;
  calls: number;
}
export interface UsageDay extends UsageTotals {
  day: string;
  models?: Record<string, UsageTotals>;
  tools?: Record<string, number>;
  chars?: { user: number; reco: number };
}

export interface AppState {
  cases: CaseRow[];
  approvals: { caseId: string; row: Row }[];
  settings: Settings;
  runner: RunnerStatus;
}

interface Conn {
  url: string;
  token: string;
  generation: number;
}

type Info = { url?: string; token?: string; error?: string; generation: number; keychain: "loading" | "ready" | "error"; keychainError?: string };

/** Wait for the runner to be up and answering. No time limit: it may still be starting. */
async function connect(onSlow?: () => void): Promise<Conn | { error: string }> {
  if (!isTauri) {
    // Browser preview: a runner started with `pnpm --filter @reco/runner dev`.
    return { url: import.meta.env.VITE_RUNNER_URL ?? "http://127.0.0.1:8788", token: import.meta.env.VITE_RUNNER_TOKEN ?? "dev", generation: 0 };
  }
  const t0 = Date.now();
  let warned = false;
  for (;;) {
    const info = await invoke<Info>("runner_info");
    if (info.error) return { error: info.error };
    if (info.url && info.token) {
      const ok = await fetch(`${info.url}/health`, { headers: { authorization: `Bearer ${info.token}` } })
        .then((r) => r.ok)
        .catch(() => false);
      if (ok) return { url: info.url, token: info.token, generation: info.generation };
    }
    if (!warned && Date.now() - t0 > 15_000) {
      warned = true;
      onSlow?.();
    }
    await new Promise((r) => setTimeout(r, 400));
  }
}

export class Api {
  constructor(readonly conn: Conn) {}
  private async req<T>(path: string, init?: RequestInit): Promise<T> {
    const isForm = init?.body instanceof FormData;
    const r = await fetch(this.conn.url + path, {
      ...init,
      headers: { authorization: `Bearer ${this.conn.token}`, ...(isForm ? {} : { "content-type": "application/json" }), ...(init?.headers ?? {}) },
    });
    const body = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(body.error ?? `Request failed (${r.status})`);
    return body as T;
  }
  state = () => this.req<AppState>("/state");
  createCase = (text: string, fileIds?: string[], model?: string) => this.req<CaseRow>("/cases", { method: "POST", body: JSON.stringify({ text, fileIds, model }) });
  getCase = (id: string) => this.req<{ case: CaseRow; thread: Row[]; files: FileMeta[] }>(`/cases/${id}`);
  patchCase = (id: string, patch: Partial<CaseRow>) => this.req<CaseRow>(`/cases/${id}`, { method: "PATCH", body: JSON.stringify(patch) });
  deleteCase = (id: string) => this.req(`/cases/${id}`, { method: "DELETE" });
  message = (id: string, text: string, fileIds?: string[]) =>
    this.req<{ queued: boolean }>(`/cases/${id}/messages`, { method: "POST", body: JSON.stringify({ text, fileIds }) });
  answer = (id: string, row: string, answer: string, fileIds?: string[]) =>
    this.req(`/cases/${id}/rows/${row}/answer`, { method: "POST", body: JSON.stringify({ answer, fileIds }) });
  decide = (id: string, row: string, approved: boolean, args?: Record<string, unknown>) =>
    this.req(`/cases/${id}/rows/${row}/decide`, { method: "POST", body: JSON.stringify({ approved, args }) });
  browserRefresh = (id: string) => this.req(`/cases/${id}/browser/refresh`, { method: "POST" });
  browserFill = (id: string, field: string) => this.req(`/cases/${id}/browser/fill`, { method: "POST", body: JSON.stringify({ field }) });
  browserKeys = (id: string, e: { text?: string; key?: string }) => this.req(`/cases/${id}/browser/keys`, { method: "POST", body: JSON.stringify(e) });
  stop = (id: string) => this.req<{ stopped: boolean }>(`/cases/${id}/stop`, { method: "POST" });
  browserPointer = (id: string, e: { x: number; y: number; dy?: number }) => this.req(`/cases/${id}/browser/pointer`, { method: "POST", body: JSON.stringify(e) });
  connected = (id: string, row: string, connected: boolean) =>
    this.req(`/cases/${id}/rows/${row}/connected`, { method: "POST", body: JSON.stringify({ connected }) });
  plan = (id: string, row: string, approved: boolean, plan?: string, note?: string) =>
    this.req(`/cases/${id}/rows/${row}/plan`, { method: "POST", body: JSON.stringify({ approved, plan, note }) });
  sendNow = (id: string) => this.req(`/cases/${id}/send-now`, { method: "POST" });
  handBack = (id: string, row: string) => this.req(`/cases/${id}/rows/${row}/handback`, { method: "POST" });
  upload = (files: File[], caseId?: string) => {
    const form = new FormData();
    if (caseId) form.append("caseId", caseId);
    for (const f of files) form.append("file", f);
    return this.req<FileMeta[]>("/files", { method: "POST", body: form });
  };
  file = (id: string) => this.req<FileMeta & { text: string }>(`/files/${id}`);
  rawUrl = (id: string) => `${this.conn.url}/files/${id}/raw?token=${this.conn.token}`;
  recordingUrl = (caseId: string, rowId?: string) => `${this.conn.url}/cases/${caseId}/recording?token=${this.conn.token}${rowId ? `&row=${rowId}` : ""}`;
  frameUrl = (caseId: string, n: number) => `${this.conn.url}/cases/${caseId}/browser/frame?token=${this.conn.token}&n=${n}`;
  shotUrl = (caseId: string, v: number) => `${this.conn.url}/cases/${caseId}/shot?token=${this.conn.token}&v=${v}`;
  memory = () => this.req<{ files: { path: string; content: string }[]; log: { at: string; path: string; by: string }[] }>("/memory");
  saveMemory = (path: string, content: string) => this.req("/memory", { method: "PUT", body: JSON.stringify({ path, content }) });
  deleteMemory = (path: string) => this.req(`/memory?path=${encodeURIComponent(path)}`, { method: "DELETE" });
  wipeMemory = () => this.req("/memory/wipe", { method: "POST" });
  regenerateMemory = () => this.req("/memory/regenerate", { method: "POST" });
  wipeData = () => this.req("/data/wipe", { method: "POST" });
  storage = () => this.req<StorageStatus>("/storage");
  storageTest = (cfg: StorageConfig) => this.req<{ ok: boolean; error?: string }>("/storage/test", { method: "POST", body: JSON.stringify(cfg) });
  storageSync = () => this.req<StorageStatus>("/storage/sync", { method: "POST" });
  usage = (range: number | { from: string; to: string } = 30) =>
    this.req<{ days: UsageDay[] }>(typeof range === "number" ? `/usage?days=${range}` : `/usage?from=${range.from}&to=${range.to}`);
  deleteAll = () => this.req("/all", { method: "DELETE" });
  /** Finish onboarding: saves the answers and writes them to memory. Returns the memory files written. */
  onboard = (body: { profile: Settings["profile"]; prefs: Prefs; mode: Settings["mode"] }) =>
    this.req<{ settings: Settings; memory: string[] }>("/onboarding", { method: "POST", body: JSON.stringify(body) });
  telegram = () => this.req<TelegramStatus>("/telegram");
  telegramUnpair = () => this.req<TelegramStatus>("/telegram/unpair", { method: "POST" });
  telegramTest = () => this.req<{ ok: boolean }>("/telegram/test", { method: "POST" });
  telegramLevel = (level: "all" | "needs_me") => this.req<TelegramStatus>("/telegram/level", { method: "POST", body: JSON.stringify({ level }) });
  /** Hands the Reco account session to the runner (null on sign-out). */
  setCloud = (s: { url: string; token: string; anonKey?: string } | null) => this.req<{ ok: boolean }>("/cloud", { method: "POST", body: JSON.stringify(s ?? {}) });
  patchSettings = (patch: Partial<Settings>) => this.req<Settings>("/settings", { method: "PATCH", body: JSON.stringify(patch) });
  apps = () => this.req<{ id: string; toolkit: string; status: string }[]>("/apps");
  connectApp = (toolkit: string) => this.req<{ id: string; redirectUrl: string | null }>(`/apps/${toolkit}/connect`, { method: "POST" });
  disconnectApp = (id: string) => this.req(`/apps/${id}`, { method: "DELETE" });
}

interface Ctx {
  api: Api | null;
  error: string | null;
  /** True until the first successful connection, and while reconnecting. */
  connecting: boolean;
  state: AppState | null;
  /** Saved keys: "loading" only lasts long during the one-time move out of the Keychain. */
  keychain: { status: "loading" | "ready" | "error"; error?: string };
  refresh: () => Promise<void>;
  /** Bumps when a case changes; case screens refetch on it. */
  caseVersion: Record<string, number>;
  /** Reply text streaming in, per case. Empty when nothing is streaming. */
  streams: Record<string, string>;
  /** Restart the runner so it picks up new keys. */
  reload: () => Promise<void>;
}

const RunnerCtx = createContext<Ctx | null>(null);

export function RunnerProvider({ children }: { children: ReactNode }) {
  const [api, setApi] = useState<Api | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [connecting, setConnecting] = useState(true);
  const [state, setState] = useState<AppState | null>(null);
  const [caseVersion, setCaseVersion] = useState<Record<string, number>>({});
  const [streams, setStreams] = useState<Record<string, string>>({});
  const [keychain, setKeychain] = useState<Ctx["keychain"]>({ status: isTauri ? "loading" : "ready" });
  const es = useRef<EventSource | null>(null);
  const last = useRef<AppState | null>(null);
  const show = useCallback((next: AppState) => {
    void notifyChanges(last.current, next);
    last.current = next;
    setState(next);
  }, []);
  const gen = useRef(-1);
  const busy = useRef(false);

  const attach = useCallback(async (c: Conn) => {
    const a = new Api(c);
    gen.current = c.generation;
    setApi(a);
    setError(null);
    try {
      show(await a.state());
      prepareNotifications();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
    setConnecting(false);
    es.current?.close();
    const src = new EventSource(`${c.url}/events?token=${c.token}`);
    src.onmessage = (m) => {
      try {
        const e = JSON.parse(m.data) as { type: string; caseId?: string; text?: string };
        // Reply text as it's written: only the streaming bubble updates, nothing refetches.
        if (e.type === "stream" && e.caseId) {
          setStreams((s) => ({ ...s, [e.caseId!]: e.text ?? "" }));
          return;
        }
        if (e.type === "case" && e.caseId) setCaseVersion((v) => ({ ...v, [e.caseId!]: (v[e.caseId!] ?? 0) + 1 }));
        void a.state().then(show).catch(() => {});
      } catch {
        /* ignore */
      }
    };
    es.current = src;
  }, [show]);

  const reconnect = useCallback(async () => {
    if (busy.current) return;
    busy.current = true;
    setConnecting(true);
    try {
      const c = await connect(() => setError("Reco is taking a while to start…"));
      if ("error" in c) setError(c.error);
      else await attach(c);
    } finally {
      busy.current = false;
      setConnecting(false);
    }
  }, [attach]);

  useEffect(() => {
    void reconnect();
    // If the runner restarts on its own (crash recovery), follow it to its new port.
    const watch = isTauri
      ? setInterval(async () => {
          const info = await invoke<Info>("runner_info").catch(() => null);
          if (info) setKeychain({ status: info.keychain, error: info.keychainError });
          if (busy.current) return;
          if (info && info.generation !== gen.current && (info.url || info.error)) void reconnect();
        }, 1500)
      : undefined;
    return () => {
      es.current?.close();
      if (watch) clearInterval(watch);
    };
  }, [reconnect]);

  const value = useMemo<Ctx>(
    () => ({
      api,
      error,
      connecting,
      state,
      keychain,
      caseVersion,
      streams,
      refresh: async () => {
        if (api) show(await api.state());
      },
      reload: async () => {
        if (!isTauri) return;
        busy.current = true;
        setConnecting(true);
        try {
          await invoke("restart_runner");
          const c = await connect();
          if ("error" in c) setError(c.error);
          else await attach(c);
        } finally {
          busy.current = false;
          setConnecting(false);
        }
      },
    }),
    [api, error, connecting, state, keychain, caseVersion, streams, attach, show],
  );

  return <RunnerCtx.Provider value={value}>{children}</RunnerCtx.Provider>;
}

export function useRunner() {
  const c = useContext(RunnerCtx);
  if (!c) throw new Error("useRunner outside RunnerProvider");
  return c;
}

/** Live case detail that refetches whenever the runner reports a change. */
export function useCase(id: string | undefined) {
  const { api, caseVersion } = useRunner();
  const [data, setData] = useState<{ case: CaseRow; thread: Row[]; files: FileMeta[] } | null>(null);
  const [missing, setMissing] = useState(false);
  const v = id ? caseVersion[id] ?? 0 : 0;
  useEffect(() => {
    if (!api || !id) return;
    let live = true;
    api
      .getCase(id)
      .then((d) => live && (setData(d), setMissing(false)))
      .catch(() => live && setMissing(true));
    return () => {
      live = false;
    };
  }, [api, id, v]);
  return { data, missing, reload: () => id && api?.getCase(id).then(setData) };
}

export const pendingOf = (state: AppState | null) => state?.approvals ?? [];
