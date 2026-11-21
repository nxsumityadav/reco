/**
 * The Mac's side of Reco 24/7: keeps the cloud copy of every case current so the Trigger.dev worker
 * can chase cases while this Mac is off, and brings back what it did.
 *
 *   start      pull first (what the cloud did while the Mac was off), then push what's new here
 *   on change  push the changed case a moment later (the Store reports every change)
 *   each minute  heartbeat (the cloud leaves cases alone while it's fresh), pull, push
 *
 * Runs only with a signed-in Reco account. Vault values are scrubbed from everything before it
 * leaves; the person's own files go up as names and sizes only.
 */
import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname, relative } from "node:path";
import type { MemorySaver } from "@langchain/langgraph";
import type { VaultField } from "@reco/agent";
import type { CaseRow, FileRow, Store, StoreChange, ThreadRow } from "../store";
import { exportThread, importThread, type SavedThread } from "./checkpoint";
import type { CloudDb, PushInput, RemoteCase, RemoteFile } from "./db";
import { fingerprint, mergeCase } from "./merge";
import { scrubVault } from "./scrub";

interface CaseMeta {
  /** The cloud's rev when this Mac last matched it. */
  rev: number;
  /** Fingerprints of what was last sent or received, per row and file, and of the agent state. */
  rows: Record<string, string>;
  files: Record<string, string>;
  checkpoint?: string;
  /** Audit lines already sent (by count of this Mac's own lines). */
  audit: number;
  /** Highest cloud audit entry already appended here. */
  cloudAudit: number;
}

interface SyncMeta {
  user: string;
  cases: Record<string, CaseMeta>;
  /** Cases changed here and not yet in the cloud. Kept on disk so offline changes go up later. */
  dirty: string[];
  /** Fingerprint of each memory file's (scrubbed) content as last synced. */
  memory: Record<string, string>;
  wiped?: boolean;
  /** Gmail message ids already shared with the cloud. */
  mailSent?: string[];
}

/** Cloud audit lines are tagged so they're never sent back as the Mac's own. */
const FROM_CLOUD = '"src":"cloud"';

export interface SyncOptions {
  store: Store;
  checkpoints: MemorySaver;
  /** The Mac's vault values, only to scrub them out of what's sent. */
  vault: Partial<Record<VaultField, string>>;
  db: CloudDb;
  userId: string;
  /** After a case changed from the cloud: tell the app, and let waiting inputs run. */
  onPulled?: (caseId: string) => void;
  /** How long to wait after a change before pushing (changes come in bursts). */
  pushDelayMs?: number;
}

export class CloudSync {
  private meta: SyncMeta;
  private leases = new Map<string, number>();
  private timer: ReturnType<typeof setTimeout> | null = null;
  private busy: Promise<void> | null = null;
  private memoryDirty = true;
  lastError: string | null = null;
  lastSync: string | null = null;

  constructor(private o: SyncOptions) {
    this.meta = this.load();
    if (this.meta.user !== o.userId) {
      // A different account on this Mac (or the first sync): everything here is new to the cloud.
      this.meta = { user: o.userId, cases: {}, dirty: o.store.cases().map((c) => c.id), memory: {} };
      this.save();
    }
  }

  /** Start listening for changes and do the first full sync. */
  start() {
    this.o.store.onChange = (c) => this.changed(c);
    return this.cycle();
  }

  stop() {
    if (this.o.store.onChange) this.o.store.onChange = undefined;
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
  }

  /** A cloud run is working on this case right now: don't run it here. */
  leased(caseId: string) {
    return (this.leases.get(caseId) ?? 0) > Date.now();
  }

  status() {
    return { lastSync: this.lastSync, error: this.lastError, pending: this.meta.dirty.length };
  }

  private changed(c: StoreChange) {
    if (c.what === "memory") this.memoryDirty = true;
    else if (c.what === "settings" || c.what === "brands") return; // sent with the next heartbeat
    else if (c.what === "wipe") {
      this.meta.wiped = true;
      this.meta.dirty = [];
    } else if ("caseId" in c && c.caseId !== "inbox" && !this.meta.dirty.includes(c.caseId)) this.meta.dirty.push(c.caseId);
    this.save();
    if (this.timer) clearTimeout(this.timer);
    this.timer = setTimeout(() => void this.push().catch(() => {}), this.o.pushDelayMs ?? 1500);
  }

  /** Heartbeat, pull, push. One at a time; a call while one runs waits for it. */
  cycle(): Promise<void> {
    if (this.busy) return this.busy;
    this.busy = (async () => {
      try {
        await this.heartbeat();
        if (this.meta.wiped) await this.wipeRemote();
        await this.pull();
        await this.pushNow();
        await this.syncMemory();
        await this.syncMailSeen();
        this.lastError = null;
        this.lastSync = new Date().toISOString();
      } catch (e) {
        this.lastError = e instanceof Error ? e.message : String(e);
      } finally {
        this.busy = null;
      }
    })();
    return this.busy;
  }

  /** Push dirty cases (after a change). Waits for a running cycle first. */
  async push() {
    if (this.busy) await this.busy;
    this.busy = this.pushNow()
      .catch((e) => void (this.lastError = e instanceof Error ? e.message : String(e)))
      .finally(() => (this.busy = null));
    return this.busy;
  }

  // ── Heartbeat ──────────────────────────────────────────────────────────────────────────────────
  private async heartbeat() {
    const s = this.o.store.settings();
    const vaultFields = Object.entries(this.o.vault)
      .filter(([, v]) => !!v)
      .map(([k]) => k);
    // Every minute, so the cloud knows this Mac is on; settings ride along (small).
    await this.o.db.heartbeat({ settings: this.scrub(s), brands: this.scrub(this.o.store.ownBrands()), vaultFields });
  }

  // ── Pull ───────────────────────────────────────────────────────────────────────────────────────
  private async pull() {
    const { store, db } = this.o;
    const heads = await db.heads();
    const seen = new Set<string>();
    for (const h of heads) {
      seen.add(h.id);
      const wasLeased = this.leased(h.id);
      this.leases.set(h.id, h.leaseUntil ? Date.parse(h.leaseUntil) : 0);
      const m = this.meta.cases[h.id];
      // A cloud run let go without saving anything (it failed early): inputs that waited can run.
      if (wasLeased && !this.leased(h.id) && m?.rev === h.rev) this.o.onPulled?.(h.id);
      const local = store.case(h.id);
      if (!local) {
        if (m) {
          // Deleted on this Mac: delete the cloud copy too.
          await db.remove(h.id);
          delete this.meta.cases[h.id];
          continue;
        }
        // New to this Mac (made in the cloud, or this is another Mac of the same person).
        const r = await db.pull(h.id);
        if (r) this.applyRemote(r, null);
        continue;
      }
      if (m && m.rev === h.rev) continue; // the cloud copy hasn't moved
      if (this.leased(h.id)) continue; // a cloud run is mid-way: take it when it's done
      const r = await db.pull(h.id);
      if (!r) continue;
      if (m && !this.meta.dirty.includes(h.id)) this.applyRemote(r, m);
      else this.mergeRemote(r, m);
    }
    // Here but not in the cloud: never synced (pushed below), or deleted in the cloud by another
    // device. Nothing is ever deleted from this Mac by the sync: push it again.
    for (const c of store.cases()) {
      if (seen.has(c.id)) continue;
      delete this.meta.cases[c.id];
      if (!this.meta.dirty.includes(c.id)) this.meta.dirty.push(c.id);
    }
    this.save();
  }

  /** Take the cloud's copy as is: nothing changed here since the last sync. */
  private applyRemote(r: RemoteCase, m: CaseMeta | null) {
    const { store } = this.o;
    store.quietly(() => {
      store.putCaseRaw(r.data);
      store.setThread(r.id, r.rows);
      store.putFileRows(this.filesFromRemote(r));
      importThread(this.o.checkpoints, r.id, r.checkpoint);
      const fresh = r.audit.filter((a) => a.source === "cloud" && a.id > (m?.cloudAudit ?? 0));
      store.appendAudit(r.id, fresh.map((a) => JSON.stringify({ ...a.line, src: "cloud" })));
    });
    this.meta.cases[r.id] = this.metaFor(r, m);
    this.meta.dirty = this.meta.dirty.filter((x) => x !== r.id);
    this.o.onPulled?.(r.id);
  }

  /** Both sides changed: keep everything, then push the merged case. */
  private mergeRemote(r: RemoteCase, m: CaseMeta | undefined) {
    const { store } = this.o;
    const local = store.case(r.id)!;
    const merged = mergeCase(
      { data: local, rows: store.thread(r.id), checkpoint: exportThread(this.o.checkpoints, r.id) },
      { data: r.data, rows: r.rows, checkpoint: r.checkpoint },
    );
    store.quietly(() => {
      store.putCaseRaw(merged.data);
      store.setThread(r.id, merged.rows);
      store.putFileRows(this.filesFromRemote(r));
      if (merged.winner === "remote") importThread(this.o.checkpoints, r.id, r.checkpoint);
      const fresh = r.audit.filter((a) => a.source === "cloud" && a.id > (m?.cloudAudit ?? 0));
      store.appendAudit(r.id, fresh.map((a) => JSON.stringify({ ...a.line, src: "cloud" })));
    });
    // Known at the cloud's rev, with nothing marked as sent: the push sends the merged whole.
    this.meta.cases[r.id] = { ...this.metaFor(r, m ?? null), rows: {}, files: {}, checkpoint: undefined };
    if (!this.meta.dirty.includes(r.id)) this.meta.dirty.push(r.id);
    this.o.onPulled?.(r.id);
  }

  private metaFor(r: RemoteCase, m: CaseMeta | null): CaseMeta {
    const own = this.o.store.auditLines(r.id).filter((l) => !l.includes(FROM_CLOUD)).length;
    return {
      rev: r.rev,
      rows: Object.fromEntries(r.rows.map((row) => [row.id, fingerprint(row)])),
      files: Object.fromEntries(r.files.map((f) => [f.id, fingerprint(f)])),
      checkpoint: r.checkpoint ? fingerprint(r.checkpoint) : undefined,
      audit: Math.max(m?.audit ?? 0, own),
      cloudAudit: Math.max(m?.cloudAudit ?? 0, ...r.audit.filter((a) => a.source === "cloud").map((a) => a.id)),
    };
  }

  /** File rows for this Mac: keeps local paths and text; Reco's cloud drafts are written to disk. */
  private filesFromRemote(r: RemoteCase): FileRow[] {
    const { store } = this.o;
    return r.files.map((f) => {
      const here = store.file(f.id);
      if (here) return { ...here, remote: f.remote ?? here.remote };
      const abs = store.p("files", f.case_id, `${f.id}-${f.name.replace(/[^\w.\- ]+/g, "_").slice(0, 120) || "file"}`);
      if (f.origin === "reco" && f.text != null) {
        mkdirSync(dirname(abs), { recursive: true });
        writeFileSync(abs, f.text);
      }
      return {
        id: f.id,
        caseId: f.case_id,
        name: f.name,
        kind: f.kind as FileRow["kind"],
        origin: f.origin,
        size: f.size,
        path: relative(store.root, abs),
        text: f.text ?? "(This file was added on another device and isn't on this Mac.)",
        createdAt: f.created_at,
        ...(f.remote ? { remote: f.remote } : {}),
      };
    });
  }

  // ── Push ───────────────────────────────────────────────────────────────────────────────────────
  private async pushNow() {
    for (const id of [...this.meta.dirty]) {
      try {
        await this.pushCase(id);
      } catch (e) {
        this.lastError = e instanceof Error ? e.message : String(e);
      }
    }
    if (this.memoryDirty) await this.syncMemory();
  }

  private async pushCase(id: string, retried = false): Promise<void> {
    const { store, db } = this.o;
    const data = store.case(id);
    const m = this.meta.cases[id];
    if (!data) {
      // Deleted here.
      if (m) await db.remove(id);
      delete this.meta.cases[id];
      this.done(id);
      return;
    }
    if (this.leased(id)) return; // stays dirty; goes up once the cloud run hands the case back

    const p = casePayload(store, this.o.checkpoints, id, m, { stripFiles: true });
    const payload = this.scrub({ ...p.input, baseRev: m?.rev ?? null });
    const res = await db.push(payload);
    if (res.ok) {
      this.meta.cases[id] = { ...p.next, rev: res.rev, cloudAudit: m?.cloudAudit ?? 0 };
      this.done(id);
      return;
    }
    if (res.reason === "leased") {
      this.leases.set(id, Date.now() + 60_000);
      return;
    }
    if (res.reason === "deleted") {
      // Deleted in the cloud by another device: send it again as new.
      delete this.meta.cases[id];
      if (!retried) return this.pushCase(id, true);
      return;
    }
    // The cloud moved on: merge its copy in, then send the result.
    if (retried) return;
    const r = await db.pull(id);
    if (r) this.mergeRemote(r, m);
    return this.pushCase(id, true);
  }

  private done(id: string) {
    this.meta.dirty = this.meta.dirty.filter((x) => x !== id);
    this.save();
  }

  private async wipeRemote() {
    for (const h of await this.o.db.heads()) await this.o.db.remove(h.id);
    for (const f of await this.o.db.memory()) if (f.path !== "MEMORY.md") await this.o.db.removeMemory(f.path);
    this.meta = { user: this.o.userId, cases: {}, dirty: this.o.store.cases().map((c) => c.id), memory: {} };
    this.save();
  }

  // ── Memory ─────────────────────────────────────────────────────────────────────────────────────
  private async syncMemory() {
    const { store, db } = this.o;
    const remote = new Map((await db.memory()).map((f) => [f.path, f.content]));
    const local = new Map(store.memory().map((f) => [f.path, this.scrub(f.content)]));
    const base = this.meta.memory;
    for (const [path, content] of local) {
      const h = fingerprint(content);
      const r = remote.get(path);
      const rh = r === undefined ? undefined : fingerprint(r);
      if (h === rh) base[path] = h;
      else if (rh !== undefined && h === base[path]) {
        // Unchanged here, changed in the cloud (a cloud run learned something): take it.
        store.quietly(() => store.writeMemory(path, r!, "agent"));
        base[path] = rh;
      } else {
        await db.putMemory(path, content, "agent");
        base[path] = h;
      }
    }
    for (const [path, content] of remote) {
      if (local.has(path)) continue;
      if (base[path]) {
        // Deleted here.
        await db.removeMemory(path);
        delete base[path];
      } else {
        store.quietly(() => store.writeMemory(path, content, "agent"));
        base[path] = fingerprint(content);
      }
    }
    this.memoryDirty = false;
    this.save();
  }

  // ── Mail the watcher already handled (shared with the cloud's watcher) ──────────────────────────
  private async syncMailSeen() {
    const { store, db } = this.o;
    const remote = await db.mailSeen();
    const local = store.mailSeen();
    const have = new Set(local);
    const fromCloud = remote.filter((id) => !have.has(id));
    if (fromCloud.length) store.quietly(() => store.saveMailSeen([...local, ...fromCloud]));
    const sent = new Set(this.meta.mailSent ?? []);
    const up = local.filter((id) => !sent.has(id) && !remote.includes(id));
    if (up.length) await db.addMailSeen(up);
    this.meta.mailSent = [...sent, ...up, ...fromCloud].slice(-2000);
    this.save();
  }

  private scrub<T>(v: T): T {
    return scrubVault(v, this.o.vault);
  }

  // ── State on disk ──────────────────────────────────────────────────────────────────────────────
  private file() {
    return this.o.store.p("cloud-sync.json");
  }
  private load(): SyncMeta {
    try {
      return JSON.parse(readFileSync(this.file(), "utf8")) as SyncMeta;
    } catch {
      return { user: "", cases: {}, dirty: [], memory: {} };
    }
  }
  private save() {
    const tmp = `${this.file()}.tmp`;
    writeFileSync(tmp, JSON.stringify(this.meta));
    renameSync(tmp, this.file());
  }
}

/** File metadata for the cloud. The person's own files go up without their text. */
export function fileForCloud(f: FileRow): RemoteFile {
  return {
    id: f.id,
    case_id: f.caseId,
    name: f.name,
    kind: f.kind,
    origin: f.origin,
    size: f.size,
    remote: f.remote ?? null,
    text: f.origin === "reco" ? f.text : null,
    created_at: f.createdAt,
  };
}

/**
 * What changed in a case since `m` (everything when m is missing), ready for `push`, and the meta
 * to keep once it's in. Shared by the Mac and the cloud worker.
 */
export function casePayload(
  store: Store,
  checkpoints: MemorySaver,
  id: string,
  m: Pick<CaseMeta, "rows" | "files" | "checkpoint" | "audit"> | undefined,
  opts: { stripFiles?: boolean; auditSource?: "mac" | "cloud" } = {},
): { input: Omit<PushInput, "baseRev">; next: Omit<CaseMeta, "rev" | "cloudAudit"> } {
  const data = store.case(id) as CaseRow;
  const rows = store.thread(id);
  const rowPrints = Object.fromEntries(rows.map((r) => [r.id, fingerprint(r)]));
  const files = store.files(id).map(fileForCloud);
  const filePrints = Object.fromEntries(files.map((f) => [f.id, fingerprint(f)]));
  const cp: SavedThread | null = exportThread(checkpoints, id, { stripFiles: opts.stripFiles });
  const cpPrint = cp ? fingerprint(cp) : undefined;
  const own = store.auditLines(id).filter((l) => !l.includes(FROM_CLOUD));
  const audit = own.slice(m?.audit ?? 0).flatMap((l) => {
    try {
      return [JSON.parse(l) as Record<string, unknown>];
    } catch {
      return [];
    }
  });
  return {
    input: {
      id,
      data,
      rows: rows.filter((r: ThreadRow) => m?.rows[r.id] !== rowPrints[r.id]),
      files: files.filter((f) => m?.files[f.id] !== filePrints[f.id]),
      ...(cpPrint !== m?.checkpoint ? { checkpoint: cp } : {}),
      audit,
    },
    next: { rows: rowPrints, files: filePrints, checkpoint: cpPrint, audit: own.length },
  };
}
