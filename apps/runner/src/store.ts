/**
 * Local storage: plain files in the app's data folder. No database.
 *
 *   cases.json            all cases
 *   threads/<id>.json     what the user sees in each case
 *   files/<id>/...        uploads and artifacts
 *   files.json            file metadata
 *   memory/*.md           memory files, editable by hand
 *   brands.json           brand directory
 *   settings.json         autonomy, pause, memory, profile
 *   audit/<id>.jsonl      append-only log of every tool call
 */
import { appendFileSync, existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { BRAND_SEED, type BrandRecord } from "@reco/agent";

export type CaseStatus = "working" | "needs_you" | "waiting" | "resolved";

export interface CaseRow {
  id: string;
  title: string;
  brand: string;
  kind: "Warranty" | "Refund" | "Cancellation" | "Replacement" | "Other";
  status: CaseStatus;
  stage: number;
  orderRef?: string;
  amount?: string;
  /** What "done" means for this case, kept current by the agent ("Full refund of ₹27,990"). */
  goal?: string;
  nextCheckAt?: string;
  allowedRecipients: string[];
  allowedDomains: string[];
  model?: string; // "provider/model" or "provider"; default is the first saved provider
  paused?: boolean;
  /** A step needs the vault, which never leaves the Mac: cloud runs leave this case alone until the Mac runs it. */
  waitForMac?: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface Source {
  title: string;
  excerpt?: string;
  url?: string;
}

export interface HelperRow {
  /** A few words for the row; `task` is the full question. */
  title?: string;
  task: string;
  status: "running" | "done" | "failed";
  /** Tool calls it made so far. */
  tools: number;
  secs?: number;
  finding?: string;
}

export interface ToolStepRow {
  kind: string;
  label: string;
  detail?: string;
  secs?: number;
  running?: boolean;
}

export type ThreadRow = { id: string; at: string } & (
  | { type: "user"; text: string; fileIds?: string[]; /** Sent while Reco was working: queued until it reads it. */ delivery?: "queued" | "seen" }
  | { type: "agent"; text: string; sources?: Source[] }
  | { type: "tools"; title: string; steps: ToolStepRow[] }
  /** Helpers Reco ran in parallel, each on its own question. */
  | { type: "agents"; helpers: HelperRow[] }
  | {
      type: "question";
      question: string;
      why: string;
      options: string[];
      acceptFiles?: boolean;
      answer?: string;
      fileIds?: string[];
      /** "skipped": the user wrote a message instead of answering. */
      status: "pending" | "answered" | "skipped";
      /** Questions asked together share a batch and show as one carousel. */
      batch?: string;
      batchIndex?: number;
      /** The agent is paused on exactly this question. */
      waiting?: boolean;
    }
  | {
      type: "approval";
      tool: string;
      channel: "email" | "x" | "linkedin" | "reddit" | "browser" | "other";
      title: string;
      args: Record<string, unknown>;
      reason: string;
      status: "pending" | "approved" | "declined";
    }
  | { type: "artifact"; fileId: string; name: string; caption?: string }
  | {
      type: "browser";
      site: string;
      status: "live" | "paused" | "done";
      steps: { label: string; done: boolean }[];
      /** Steel's live view (watch, or take control) while the session runs. */
      live?: string;
      /** The Steel session and the key that lets this person fetch its recording afterwards. */
      steel?: { id: string; key: string };
    }
  | { type: "handoff"; reason: string; status: "pending" | "done" }
  | {
      type: "plan";
      title: string;
      plan?: string;
      steps?: string[];
      /** Per step, as Reco works through an approved plan. */
      progress?: ("todo" | "doing" | "done" | "skipped" | "yours")[];
      /** Stopped at the user's word ("stop", "I'll do this myself") until they write again. */
      held?: string;
      note?: string;
      status: "pending" | "approved" | "changes";
    }
  | { type: "connect"; toolkit: string; reason: string; status: "pending" | "connected" | "skipped" }
  | { type: "notice"; tone: "info" | "error"; text: string }
);

/** Omit that keeps each member of a union intact. */
type DistOmit<T, K extends PropertyKey> = T extends unknown ? Omit<T, K> : never;
export type NewRow = DistOmit<ThreadRow, "id" | "at"> & { id?: string };

export interface FileRow {
  id: string;
  caseId: string;
  name: string;
  kind: "pdf" | "image" | "email" | "post" | "form" | "doc";
  origin: "you" | "reco";
  size: number;
  path: string; // relative to the data folder
  text: string; // extracted text for the model
  createdAt: string;
  /** Object key in the user's file storage (B2 / R2) once mirrored there. */
  remote?: string;
}

export interface Settings {
  mode: "ask" | "auto_private" | "auto";
  paused: boolean;
  memoryAuto: boolean;
  profile: { name: string; email: string; city: string; state: string };
  /** Onboarding answers. */
  prefs: { tone: "polite" | "firm" | "very_firm"; language: string; shops: string[]; publicPosts: boolean };
  onboarded: boolean;
  /** "cloud": Reco's own connector keys (needs a Reco account); "own": the user's keys. */
  keysMode?: "cloud" | "own";
  /** On Reco Cloud: the browser Reco uses on this Mac. "chrome" (default) or a Steel cloud browser. */
  browserMode?: "chrome" | "steel";
  /** Reco's own models (Sarvam, a daily ₹ allowance) or the user's own keys. */
  modelsMode?: "cloud" | "own";
  /** The Telegram chat Reco reports to (paired with a one-time code). */
  telegram?: { chatId?: number; chatName?: string; code?: string; activeCase?: string; level?: "all" | "needs_me" };
}

const DEFAULT_SETTINGS: Settings = {
  mode: "ask",
  paused: false,
  memoryAuto: true,
  profile: { name: "", email: "", city: "", state: "" },
  prefs: { tone: "firm", language: "English", shops: [], publicPosts: true },
  onboarded: false,
};

/** What changed, for the cloud sync (push on change). */
export type StoreChange = { what: "case" | "thread" | "files" | "audit" | "delete"; caseId: string } | { what: "memory" | "settings" | "brands" | "wipe" };

export class Store {
  /** Called after every change made through the Store (not for changes applied with `quietly`). */
  onChange?: (c: StoreChange) => void;
  private silent = 0;
  private changed(c: StoreChange) {
    if (!this.silent) this.onChange?.(c);
  }
  /** Apply changes that came from the cloud without reporting them back as local changes. */
  quietly<T>(fn: () => T): T {
    this.silent++;
    try {
      return fn();
    } finally {
      this.silent--;
    }
  }

  constructor(readonly root: string) {
    for (const d of ["threads", "files", "memory", "audit"]) mkdirSync(join(root, d), { recursive: true });
    if (!existsSync(this.p("memory/MEMORY.md"))) writeFileSync(this.p("memory/MEMORY.md"), "# Memory\n\nWhat Reco has learned about you and the brands you deal with.\n");
  }

  p(...parts: string[]) {
    return join(this.root, ...parts);
  }

  /** Gmail message ids the mail watcher has already handled. */
  mailSeen(): string[] {
    return this.read<string[]>("mail-seen.json", []);
  }
  saveMailSeen(ids: string[]) {
    this.write("mail-seen.json", ids.slice(-2000));
  }

  private read<T>(rel: string, fallback: T): T {
    try {
      return JSON.parse(readFileSync(this.p(rel), "utf8")) as T;
    } catch {
      return fallback;
    }
  }

  /** Atomic write: never leaves a half-written file if the app quits mid-save. */
  private write(rel: string, data: unknown) {
    const file = this.p(rel);
    mkdirSync(dirname(file), { recursive: true });
    const tmp = `${file}.tmp`;
    writeFileSync(tmp, JSON.stringify(data, null, 2));
    renameSync(tmp, file);
  }

  // Settings
  settings(): Settings {
    const s = this.read<Partial<Settings>>("settings.json", {});
    return { ...DEFAULT_SETTINGS, ...s, profile: { ...DEFAULT_SETTINGS.profile, ...s.profile }, prefs: { ...DEFAULT_SETTINGS.prefs, ...s.prefs } };
  }
  saveSettings(patch: Partial<Settings>) {
    const next = { ...this.settings(), ...patch };
    this.write("settings.json", next);
    this.changed({ what: "settings" });
    return next;
  }

  // Cases
  cases(): CaseRow[] {
    return this.read<CaseRow[]>("cases.json", []).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }
  case(id: string): CaseRow | undefined {
    return this.cases().find((c) => c.id === id);
  }
  saveCase(c: CaseRow) {
    const all = this.read<CaseRow[]>("cases.json", []).filter((x) => x.id !== c.id);
    all.push({ ...c, updatedAt: new Date().toISOString() });
    this.write("cases.json", all);
    this.changed({ what: "case", caseId: c.id });
  }
  /** Write a case exactly as given (keeps its updatedAt): for cases that came from the cloud. */
  putCaseRaw(c: CaseRow) {
    this.write("cases.json", [...this.read<CaseRow[]>("cases.json", []).filter((x) => x.id !== c.id), c]);
    this.changed({ what: "case", caseId: c.id });
  }
  patchCase(id: string, patch: Partial<CaseRow>) {
    const c = this.case(id);
    if (!c) throw new Error("No such case");
    this.saveCase({ ...c, ...patch });
    return this.case(id)!;
  }
  deleteCase(id: string) {
    this.write("cases.json", this.read<CaseRow[]>("cases.json", []).filter((c) => c.id !== id));
    rmSync(this.p("threads", `${id}.json`), { force: true });
    rmSync(this.p("files", id), { recursive: true, force: true });
    this.write("files.json", this.read<FileRow[]>("files.json", []).filter((f) => f.caseId !== id));
    this.changed({ what: "delete", caseId: id });
  }

  // Threads
  thread(caseId: string): ThreadRow[] {
    return this.read<ThreadRow[]>(`threads/${caseId}.json`, []);
  }
  push(caseId: string, row: NewRow): ThreadRow {
    const full = { id: row.id ?? crypto.randomUUID(), at: new Date().toISOString(), ...row } as ThreadRow;
    this.write(`threads/${caseId}.json`, [...this.thread(caseId), full]);
    this.changed({ what: "thread", caseId });
    return full;
  }
  updateRow(caseId: string, id: string, patch: Partial<ThreadRow>) {
    this.write(
      `threads/${caseId}.json`,
      this.thread(caseId).map((r) => (r.id === id ? ({ ...r, ...patch } as ThreadRow) : r)),
    );
    this.changed({ what: "thread", caseId });
  }
  /** Replace a case's whole thread (rows that came from the cloud). */
  setThread(caseId: string, rows: ThreadRow[]) {
    this.write(`threads/${caseId}.json`, rows);
    this.changed({ what: "thread", caseId });
  }

  // Files
  files(caseId?: string): FileRow[] {
    const all = this.read<FileRow[]>("files.json", []);
    return caseId ? all.filter((f) => f.caseId === caseId) : all;
  }
  file(id: string) {
    return this.files().find((f) => f.id === id);
  }
  addFile(caseId: string, name: string, bytes: Buffer, meta: Pick<FileRow, "kind" | "origin" | "text">): FileRow {
    const id = crypto.randomUUID().slice(0, 8);
    const safe = name.replace(/[^\w.\- ]+/g, "_").slice(0, 120) || "file";
    const abs = this.p("files", caseId, `${id}-${safe}`);
    mkdirSync(dirname(abs), { recursive: true });
    writeFileSync(abs, bytes);
    const row: FileRow = { id, caseId, name, size: bytes.length, path: relative(this.root, abs), createdAt: new Date().toISOString(), ...meta };
    this.write("files.json", [...this.read<FileRow[]>("files.json", []), row]);
    this.changed({ what: "files", caseId });
    return row;
  }
  /** Add or replace file rows as given (metadata that came from the cloud). */
  putFileRows(rows: FileRow[]) {
    const ids = new Set(rows.map((r) => r.id));
    this.write("files.json", [...this.read<FileRow[]>("files.json", []).filter((f) => !ids.has(f.id)), ...rows]);
    for (const caseId of new Set(rows.map((r) => r.caseId))) this.changed({ what: "files", caseId });
  }

  /** Delete account data: every case, file, memory and log on this Mac. */
  wipe() {
    for (const e of readdirSync(this.root)) rmSync(join(this.root, e), { recursive: true, force: true });
    for (const d of ["threads", "files", "memory", "audit"]) mkdirSync(join(this.root, d), { recursive: true });
    writeFileSync(this.p("memory/MEMORY.md"), "# Memory\n\nWhat Reco has learned about you and the brands you deal with.\n");
    this.changed({ what: "wipe" });
  }

  /** Replace a file's text for the model (after OCR or a vision description). */
  setFileText(fileId: string, text: string) {
    this.write(
      "files.json",
      this.read<FileRow[]>("files.json", []).map((f) => (f.id === fileId ? { ...f, text } : f)),
    );
    const f = this.file(fileId);
    if (f) this.changed({ what: "files", caseId: f.caseId });
  }

  /** Mark a file as mirrored to file storage under `remote`. */
  markSynced(fileId: string, remote: string) {
    this.write(
      "files.json",
      this.read<FileRow[]>("files.json", []).map((f) => (f.id === fileId ? { ...f, remote } : f)),
    );
    const f = this.file(fileId);
    if (f) this.changed({ what: "files", caseId: f.caseId });
  }

  /** Move an upload made before the case existed ("inbox") into the case. */
  moveFile(fileId: string, caseId: string) {
    this.write(
      "files.json",
      this.read<FileRow[]>("files.json", []).map((f) => (f.id === fileId && f.caseId === "inbox" ? { ...f, caseId } : f)),
    );
    this.changed({ what: "files", caseId });
  }

  // Memory: real markdown files
  memory(): { path: string; content: string }[] {
    const dir = this.p("memory");
    const out: { path: string; content: string }[] = [];
    const walk = (d: string) => {
      for (const e of readdirSync(d, { withFileTypes: true })) {
        const abs = join(d, e.name);
        if (e.isDirectory()) walk(abs);
        else if (e.name.endsWith(".md")) out.push({ path: relative(dir, abs), content: readFileSync(abs, "utf8") });
      }
    };
    walk(dir);
    return out.sort((a, b) => (a.path === "MEMORY.md" ? -1 : b.path === "MEMORY.md" ? 1 : a.path.localeCompare(b.path)));
  }
  writeMemory(path: string, content: string, by: "agent" | "user") {
    if (!/^(MEMORY\.md|[a-z0-9][a-z0-9_\-/]*\.md)$/.test(path) || path.includes("..")) throw new Error("Bad memory path");
    const abs = this.p("memory", path);
    mkdirSync(dirname(abs), { recursive: true });
    writeFileSync(abs, content);
    appendFileSync(this.p("memory-log.jsonl"), JSON.stringify({ at: new Date().toISOString(), path, by, size: content.length }) + "\n");
    this.changed({ what: "memory" });
  }
  /** AI use per day: tokens and what they cost on Reco's own key (₹). */
  /** One model call: tokens and ₹, for the day and for the model. */
  recordUsage(u: { input: number; cached: number; output: number; inr: number; model?: string }) {
    this.bumpUsage((d) => {
      const add = (t: UsageTotals) => ({
        input: t.input + u.input,
        cached: t.cached + u.cached,
        output: t.output + u.output,
        inr: Math.round((t.inr + u.inr) * 10000) / 10000,
        calls: t.calls + 1,
      });
      Object.assign(d, add(d));
      const m = u.model || "unknown";
      d.models = { ...d.models, [m]: add(d.models?.[m] ?? emptyTotals()) };
    });
  }
  /** One tool call. */
  recordTool(name: string) {
    this.bumpUsage((d) => void (d.tools = { ...d.tools, [name]: (d.tools?.[name] ?? 0) + 1 }));
  }
  /** Characters the user wrote and Reco wrote back. */
  recordChars(who: "user" | "reco", n: number) {
    this.bumpUsage((d) => void (d.chars = { user: (d.chars?.user ?? 0) + (who === "user" ? n : 0), reco: (d.chars?.reco ?? 0) + (who === "reco" ? n : 0) }));
  }
  private bumpUsage(f: (d: UsageDay) => void) {
    const day = new Date().toISOString().slice(0, 10);
    const all = this.read<Record<string, UsageDay>>("usage.json", {});
    const d = all[day] ?? emptyTotals();
    f(d);
    all[day] = d;
    this.write("usage.json", all);
  }
  usageToday(): UsageDay {
    const day = new Date().toISOString().slice(0, 10);
    return this.read<Record<string, UsageDay>>("usage.json", {})[day] ?? emptyTotals();
  }
  /** The last `days` days, oldest first, with empty days filled in. */
  usageHistory(days = 30, to = new Date().toISOString().slice(0, 10)): ({ day: string } & UsageDay)[] {
    const all = this.read<Record<string, UsageDay>>("usage.json", {});
    const end = Date.parse(`${to}T00:00:00Z`);
    return Array.from({ length: days }, (_, i) => {
      const day = new Date(end - (days - 1 - i) * 86_400_000).toISOString().slice(0, 10);
      return { day, ...(all[day] ?? emptyTotals()) };
    });
  }

  /** Delete every memory file and start a fresh index. */
  wipeMemory() {
    rmSync(this.p("memory"), { recursive: true, force: true });
    mkdirSync(this.p("memory"), { recursive: true });
    writeFileSync(this.p("memory/MEMORY.md"), "# Memory\n\nWhat Reco has learned about you and the brands you deal with.\n");
    this.changed({ what: "memory" });
  }
  /** Delete cases, threads, files, memory and history, but keep settings (profile, onboarding). */
  wipeData() {
    const keep = this.settings();
    this.wipe();
    this.write("settings.json", keep);
  }
  deleteMemory(path: string) {
    if (path === "MEMORY.md" || path.includes("..")) throw new Error("Can't delete that");
    rmSync(this.p("memory", path), { force: true });
    this.changed({ what: "memory" });
  }
  memoryLog(): { at: string; path: string; by: string }[] {
    try {
      return readFileSync(this.p("memory-log.jsonl"), "utf8").trim().split("\n").filter(Boolean).map((l) => JSON.parse(l)).reverse().slice(0, 50);
    } catch {
      return [];
    }
  }

  // Brands
  brands(): BrandRecord[] {
    return this.read<BrandRecord[]>("brands.json", BRAND_SEED);
  }
  saveBrands(list: BrandRecord[]) {
    this.write("brands.json", list);
    this.changed({ what: "brands" });
  }
  /** The person's own brand directory, or null while it's still Reco's seed. */
  ownBrands(): BrandRecord[] | null {
    return existsSync(this.p("brands.json")) ? this.brands() : null;
  }

  // Audit
  audit(caseId: string, kind: string, body: Record<string, unknown>) {
    appendFileSync(this.p("audit", `${caseId}.jsonl`), JSON.stringify({ at: new Date().toISOString(), kind, ...body }) + "\n");
    this.changed({ what: "audit", caseId });
  }
  /** The case's audit log, one JSON line each. */
  auditLines(caseId: string): string[] {
    try {
      return readFileSync(this.p("audit", `${caseId}.jsonl`), "utf8").split("\n").filter(Boolean);
    } catch {
      return [];
    }
  }
  /** Append lines another device wrote (the cloud's run), oldest first. */
  appendAudit(caseId: string, lines: string[]) {
    if (lines.length) appendFileSync(this.p("audit", `${caseId}.jsonl`), lines.map((l) => `${l}\n`).join(""));
  }
  sentToday(caseId: string) {
    try {
      const today = new Date().toISOString().slice(0, 10);
      return readFileSync(this.p("audit", `${caseId}.jsonl`), "utf8")
        .split("\n")
        .filter((l) => l.startsWith(`{"at":"${today}`) && l.includes('"kind":"tool_finished"') && /private_send|public_post|form_submit/.test(l)).length;
    } catch {
      return 0;
    }
  }
}

export interface UsageTotals {
  input: number;
  cached: number;
  output: number;
  inr: number;
  calls: number;
}
export interface UsageDay extends UsageTotals {
  models?: Record<string, UsageTotals>;
  tools?: Record<string, number>;
  chars?: { user: number; reco: number };
}
const emptyTotals = (): UsageTotals => ({ input: 0, cached: 0, output: 0, inr: 0, calls: 0 });
