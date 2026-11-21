import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { splitSources } from "./sources";
import { AIMessage, HumanMessage, type BaseMessage } from "@langchain/core/messages";
import { tool, type StructuredToolInterface } from "@langchain/core/tools";
import { Command } from "@langchain/langgraph";
import {
  buildCaseGraph,
  builtInTools,
  composioTools,
  costInr,
  createModel,
  createSearch,
  recipientsOf,
  indexWith,
  MAX_MODEL_STEPS,
  researchTool,
  memoryVault,
  mergeFacts,
  reflect,
  type BrowserSession,
  type GuardedTool,
  type Vault,
  type ModelConfig,
  type Pause,
  type Resume,
  type Services,
} from "@reco/agent";
import { z } from "zod";
import { cdpBrowser, type CdpBrowser, findAgentBrowser, localBrowser, refreshShot, typeIntoFocused } from "./browser";
import { seedMemory } from "./onboarding";
import { readUrl } from "./reader";
import { canSee, readFile, VISION_ORDER, VISION_PROMPT, visionJpeg } from "./understand";
import { LIMITS, uploadBlocked } from "./limits";
import { CloudFileSync, FileSync, parseStorage, type StorageConfig } from "./storage";
import { FileSaver } from "./saver";
import type { CaseRow, Source, Store, ThreadRow, ToolStepRow } from "./store";

export interface Secrets {
  models: (ModelConfig & { label?: string })[];
  services: Partial<Record<"composio" | "tinyfish" | "firecrawl" | "tavily" | "exa" | "brave" | "browserbase" | "steel" | "storage" | "telegram", string>>;
  vault: Partial<Record<"email" | "phone" | "address" | "pin_code", string>>;
}

export const LOCAL_USER = "reco-local-user";

/** How a Runner is set up beyond the store and keys. The Mac uses the defaults; the cloud worker sets them. */
export interface RunnerOptions {
  /** Composio user id (the Supabase user id in the cloud). */
  userId?: string;
  /** The browser for a case. Default: the Mac's own Chrome through agent-browser, if installed. */
  browser?: ((caseId: string, onPage: (url: string) => void) => BrowserSession) | null;
  /** The vault. Default: the Mac's values from the Keychain (secrets.vault). */
  vault?: Vault;
  /** A case another device is working on right now (a cloud run's lease): inputs wait for it. */
  elsewhere?: (caseId: string) => boolean;
  /**
   * Running on Reco's own server (the 24/7 worker): Reco's Composio and search keys are in
   * `secrets` and are used directly for `userId`, never through the reco-connect proxy.
   */
  onServer?: boolean;
  /** Load the app tools some other way (tests). */
  composioTools?: () => Promise<GuardedTool[]>;
  /** The Composio client for the mail watcher, some other way (tests). */
  composioClient?: () => Promise<{ tools: { execute(slug: string, body: Record<string, unknown>): Promise<unknown> } } | null>;
}

type Emit = (e: { type: "case" | "state" | "stream"; caseId?: string; text?: string }) => void;

const toolLabel: Record<string, { kind: string; label: string; detail?: (a: Record<string, unknown>) => string | undefined }> = {
  memory_view: { kind: "memory", label: "Read memory" },
  memory_write: { kind: "memory", label: "Saved to memory", detail: (a) => String(a.path) },
  load_skill: { kind: "memory", label: "Loaded a playbook", detail: (a) => String(a.name) },
  case_files: { kind: "file", label: "Read the case files" },
  create_artifact: { kind: "artifact", label: "Wrote a draft", detail: (a) => String(a.name) },
  brand_lookup: { kind: "cases", label: "Looked up the brand", detail: (a) => String(a.name) },
  brand_update: { kind: "cases", label: "Saved a brand contact", detail: (a) => `${a.name}: ${a.field}` },
  web_search: { kind: "search", label: "Searched the web", detail: (a) => String(a.query) },
  research: { kind: "search", label: "Researched in parallel", detail: (a) => `${(a.tasks as unknown[] | undefined)?.length ?? 0} helpers` },
  plan_hold: { kind: "cases", label: "Put the plan on hold" },
  case_law_search: { kind: "search", label: "Searched case law", detail: (a) => String(a.query) },
  legal_verify: { kind: "search", label: "Checked a judgment", detail: (a) => String(a.case_name ?? hostOf(String(a.url))) },
  browser_open: { kind: "browser", label: "Opened a page", detail: (a) => hostOf(String(a.url)) },
  browser_fill: { kind: "browser", label: "Filled a field" },
  browser_click: { kind: "browser", label: "Clicked" },
  browser_upload: { kind: "browser", label: "Attached a file" },
  browser_submit: { kind: "browser", label: "Submitted the form" },
  case_update: { kind: "cases", label: "Updated the case" },
  GMAIL_FETCH_EMAILS: { kind: "gmail", label: "Searched Gmail", detail: (a) => (a.query ? String(a.query) : undefined) },
  GMAIL_FETCH_MESSAGE_BY_THREAD_ID: { kind: "gmail", label: "Read an email thread" },
  GMAIL_GET_ATTACHMENT: { kind: "gmail", label: "Read an attachment" },
  GMAIL_SEND_EMAIL: { kind: "gmail", label: "Sent an email", detail: (a) => String(a.recipient_email ?? "") },
  GMAIL_REPLY_TO_THREAD: { kind: "gmail", label: "Replied to an email" },
  GMAIL_CREATE_EMAIL_DRAFT: { kind: "gmail", label: "Drafted an email" },
};

function hostOf(u: string) {
  try {
    return new URL(u).hostname.replace(/^www\./, "");
  } catch {
    return u;
  }
}

function textOf(m: BaseMessage): string {
  const c = m.content;
  if (typeof c === "string") return c;
  return c.map((p) => (typeof p === "string" ? p : "text" in p && typeof p.text === "string" ? p.text : "")).join("");
}

/** Split "…body…\n\nSources:\n1. Invoice.pdf\n2. https://…" into text and sources. */
const channelOf = (toolName: string): ThreadRow extends infer _ ? "email" | "x" | "linkedin" | "reddit" | "browser" | "other" : never => {
  if (toolName.startsWith("GMAIL")) return "email";
  if (toolName.startsWith("TWITTER")) return "x";
  if (toolName.startsWith("LINKEDIN")) return "linkedin";
  if (toolName.startsWith("REDDIT")) return "reddit";
  if (toolName.startsWith("browser_")) return "browser";
  return "other";
};

const approvalTitle = (toolName: string) =>
  ({
    GMAIL_SEND_EMAIL: "Send email",
    GMAIL_REPLY_TO_THREAD: "Reply by email",
    TWITTER_CREATION_OF_A_POST: "Post on X",
    LINKEDIN_CREATE_LINKED_IN_POST: "Post on LinkedIn",
    REDDIT_CREATE_REDDIT_POST: "Post on Reddit",
    TWITTER_SEND_A_NEW_MESSAGE_TO_A_USER: "Send a DM on X",
    TWITTER_SEND_A_NEW_MESSAGE_TO_A_DM_CONVERSATION: "Reply by DM on X",
    REDDIT_POST_REDDIT_COMMENT: "Reply on Reddit",
    browser_submit: "Submit form",
    browser_upload: "Attach a file to the form",
    memory_write: "Save to memory",
    brand_update: "Save a brand contact",
    request_handoff: "Your turn in the browser",
  })[toolName] ?? toolName.replace(/_/g, " ").toLowerCase();

export class Runner {
  private saver: FileSaver;
  private running = new Set<string>();
  /** Inputs that arrived while a case was running; they run in order right after. */
  /** Plan auto-continues per case: steps left last time, and tries without progress. */
  private stalls = new Map<string, { left: number; tries: number }>();
  /** Runs in a row that ended because they used every step. */
  private extensions = new Map<string, number>();
  private queue = new Map<string, ({ message: string } | { resume: Resume })[]>();

  /** Messages sent while a case was running, read by the agent at its next step. */
  private inbox = new Map<string, { rowId: string; text: string }[]>();
  /** Stops the current run's model call (Send now). */
  private aborts = new Map<string, AbortController>();

  /** Hand the waiting messages to the agent and mark them Seen. */
  private takeInbox(caseId: string) {
    const items = this.inbox.get(caseId) ?? [];
    this.inbox.delete(caseId);
    for (const m of items) this.store.updateRow(caseId, m.rowId, { delivery: "seen" } as Partial<ThreadRow>);
    if (items.length) this.emit({ type: "case", caseId });
    return items.map((m) => m.text);
  }

  /** Runs the person stopped; nothing starts again until they write. */
  private stopped = new Set<string>();
  /** Stop: end the run in progress. Waiting messages stay for the next one. */
  stop(caseId: string) {
    if (!this.running.has(caseId)) return false;
    this.stopped.add(caseId);
    this.queue.delete(caseId);
    this.aborts.get(caseId)?.abort();
    return true;
  }

  /** Send now: stop the model call in progress and start again with what the user wrote. */
  sendNow(caseId: string) {
    const ac = this.aborts.get(caseId);
    if (ac && this.running.has(caseId)) ac.abort();
    else if (this.inbox.get(caseId)?.length) void this.run(caseId, { message: this.takeInbox(caseId).join("\n\n") });
  }

  /** The model id a case uses, for pricing. */
  private modelIdFor(caseId: string) {
    const c = this.store.case(caseId);
    const [provider, ...rest] = (c?.model ?? "").split("/");
    const m = this.secrets.models.find((x) => x.provider === provider) ?? this.secrets.models[0];
    return m?.provider === provider && rest.length ? rest.join("/") : (m?.model ?? "");
  }

  private enqueue(caseId: string, input: { message: string } | { resume: Resume }) {
    if (this.running.has(caseId)) {
      this.queue.set(caseId, [...(this.queue.get(caseId) ?? []), input]);
      return true;
    }
    void this.run(caseId, input);
    return false;
  }
  private composio: GuardedTool[] | null = null;

  private userId: string;
  constructor(
    private store: Store,
    private secrets: Secrets,
    private emit: Emit,
    private opts: RunnerOptions = {},
  ) {
    this.saver = new FileSaver(store.p("checkpoints.json"));
    this.userId = opts.userId ?? LOCAL_USER;
  }

  /** The graph checkpointer, for the cloud sync (export and import a case's state). */
  get checkpoints() {
    return this.saver;
  }

  /** Mirror files that aren't in file storage yet. One pass at a time; errors wait for the next. */
  private syncing = false;
  private syncError: string | null = null;
  fileSync(): FileSync | CloudFileSync | null {
    const cfg = parseStorage(this.secrets.services.storage);
    if (cfg && !this.viaCloud) return new FileSync(cfg);
    if (this.viaCloud) return new CloudFileSync(this.connectBase, () => this.cloud?.token ?? null);
    return cfg ? new FileSync(cfg) : null;
  }
  async syncFiles() {
    const sync = this.fileSync();
    if (!sync || this.syncing) return;
    this.syncing = true;
    try {
      for (const f of this.store.files().filter((x) => !x.remote && x.caseId !== "inbox")) {
        const key = sync.key(`cases/${f.caseId}/${f.id}-${f.name}`);
        const abs = this.store.p(f.path);
        if (!existsSync(abs)) continue;
        await sync.put(key, readFileSync(abs), f.kind === "pdf" ? "application/pdf" : f.kind === "image" ? "image/*" : "text/plain; charset=utf-8");
        this.store.markSynced(f.id, key);
      }
      this.syncError = null;
    } catch (e) {
      this.syncError = e instanceof Error ? e.message : String(e);
    } finally {
      this.syncing = false;
    }
  }
  /** Bring back a file that's in storage but missing on this Mac (a new Mac, a cleared folder). */
  async restoreFile(id: string) {
    const f = this.store.file(id);
    const sync = this.fileSync();
    if (!f?.remote || !sync || existsSync(this.store.p(f.path))) return;
    const bytes = await sync.get(f.remote);
    mkdirSync(dirname(this.store.p(f.path)), { recursive: true });
    writeFileSync(this.store.p(f.path), bytes);
  }
  storageStatus() {
    const cfg = parseStorage(this.secrets.services.storage);
    const files = this.store.files().filter((f) => f.caseId !== "inbox");
    const usedBytes = this.store.files().reduce((n, f) => n + f.size, 0);
    return { configured: !!cfg, provider: cfg?.provider ?? null, bucket: cfg?.bucket ?? null, synced: files.filter((f) => f.remote).length, total: files.length, error: this.syncError, usedBytes, limits: LIMITS };
  }
  async testStorage(cfg: StorageConfig) {
    await new FileSync(cfg).test();
  }

  status() {
    return {
      models: this.secrets.models.map((m) => ({ provider: m.provider, model: m.model, label: m.label ?? m.provider })),
      services: Object.fromEntries(Object.entries(this.secrets.services).map(([k, v]) => [k, !!v])),
      vault: Object.keys(this.secrets.vault).filter((k) => this.secrets.vault[k as keyof Secrets["vault"]]),
      browser: this.opts.browser ? "cloud" : findAgentBrowser() ? "local" : null,
      search: this.searchProvider(),
      usage: this.store.usageToday(),
    };
  }

  /** First search provider with a key, else Firecrawl's keyless mode. */
  private searchProvider(): "tinyfish" | "tavily" | "exa" | "brave" | "firecrawl" {
    return (["tinyfish", "tavily", "exa", "brave"] as const).find((p) => this.secrets.services[p]) ?? "firecrawl";
  }

  private services(caseId: string): Services {
    const s = this.store;
    const search = this.viaCloud
      ? createSearch({ provider: "reco", apiKey: this.cloud!.token, baseUrl: this.connectBase })
      : createSearch({ provider: this.searchProvider(), apiKey: this.secrets.services[this.searchProvider()] });

    return {
      brands: {
        list: async () => s.brands(),
        update: async (name, field, contact) => s.saveBrands(s.brands().map((b) => (b.name === name ? { ...b, [field]: contact } : b))),
      },
      inbox: { take: async (id) => this.takeInbox(id) },
      usage: {
        record: async (id, u) => {
          s.recordUsage({ ...u, inr: costInr(this.modelIdFor(id), u), model: this.modelIdFor(id) });
        },
      },
      memory: {
        list: async () => s.memory(),
        write: async (_u, path, content, by) => {
          s.writeMemory(path, content, by);
          this.emit({ type: "state" });
        },
        remove: async (_u, path) => {
          s.deleteMemory(path);
          this.emit({ type: "state" });
        },
      },
      cases: {
        get: async (id) => {
          const c = s.case(id)!;
          return {
            id,
            userId: this.userId,
            title: c.title,
            brand: c.brand,
            kind: c.kind,
            status: c.status,
            stage: c.stage,
            orderRef: c.orderRef,
            allowedRecipients: c.allowedRecipients,
            allowedDomains: c.allowedDomains,
            activePlan: activePlanText(s.thread(id)),
          };
        },
        pastSummaries: async (_u, exclude) =>
          s
            .cases()
            .filter((c) => c.id !== exclude)
            .slice(0, 12)
            .map((c) => `- ${c.title} (${c.brand}, ${c.status})`)
            .join("\n"),
        brief: async (id) =>
          s
            .thread(id)
            .filter((r) => r.type === "user" || r.type === "agent" || (r.type === "question" && r.answer))
            .slice(-12)
            .map((r) => (r.type === "user" ? `User: ${r.text}` : r.type === "agent" ? `Reco: ${r.text}` : r.type === "question" ? `Q: ${r.question} → ${r.answer}` : ""))
            .join("\n"),
        sentToday: async (id) => s.sentToday(id),
      },
      files: {
        list: async (id) => {
          await this.filesReady(id);
          return s.files(id).map((f) => ({ id: f.id, name: f.name, origin: f.origin, text: f.text, path: s.p(f.path) }));
        },
      },
      artifacts: {
        create: async (id, a) => {
          const f = s.addFile(id, a.name.endsWith(".md") ? a.name : `${a.name}.md`, Buffer.from(a.content), {
            kind: a.kind === "email" ? "email" : a.kind === "post" ? "post" : a.kind === "form" ? "form" : "doc",
            origin: "reco",
            text: a.content,
          });
          s.push(id, { type: "artifact", fileId: f.id, name: a.name });
          this.emit({ type: "case", caseId: id });
          return { id: f.id };
        },
      },
      events: { log: async (id, kind, body) => s.audit(id, kind, body) },
      search,
      reader: { read: readUrl },
      browser: this.opts.browser
        ? {
            start: async (id) => {
              const row = s.push(id, { type: "browser", site: "", status: "live", steps: [] });
              this.emit({ type: "case", caseId: id });
              return this.opts.browser!(id, (url) => {
                s.updateRow(id, row.id, { site: hostOf(url) } as Partial<ThreadRow>);
                this.emit({ type: "case", caseId: id });
              });
            },
          }
        : this.opts.browser === null
          ? null
          : this.viaCloud && s.settings().browserMode === "steel" && findAgentBrowser()
          ? {
              // Reco Cloud's Steel browser, chosen in Connectors → Browser. One per case: later runs
              // reuse it, and it's released as soon as Reco is done with it (it bills while open).
              start: async (id) => this.tracked(id, await this.steelFor(id)),
            }
          : findAgentBrowser()
        ? {
            start: async (id) => {
              const row = s.push(id, { type: "browser", site: "", status: "live", steps: [] });
              this.emit({ type: "case", caseId: id });
              return localBrowser(id, s.p("shots"), (_file, url) => {
                s.updateRow(id, row.id, { site: hostOf(url) } as Partial<ThreadRow>);
                this.emit({ type: "case", caseId: id });
              });
            },
          }
        : null,
      settings: {
        get: async () => {
          const st = s.settings();
          const c = s.case(caseId);
          return { userName: st.profile.name || "the customer", mode: st.mode, paused: st.paused || !!c?.paused, memoryAuto: st.memoryAuto, publicPosts: st.prefs.publicPosts };
        },
      },
    };
  }

  /** Lets the model name the case and keep its facts current. Only touches this case. */
  /** Tick off the approved plan's to-do steps as Reco works, like Claude's task list. */
  private planStepTool(caseId: string): GuardedTool {
    return {
      effect: "draft",
      tool: tool(
        async ({ step, status }) => {
          const plan = [...this.store.thread(caseId)].reverse().find((r) => r.type === "plan" && r.status === "approved");
          if (!plan || plan.type !== "plan" || !plan.steps?.length) return "There's no approved plan with steps yet.";
          const i = step - 1;
          if (i < 0 || i >= plan.steps.length) return `The plan has steps 1 to ${plan.steps.length}.`;
          const progress = [...(plan.progress ?? plan.steps.map(() => "todo" as const))];
          // Only one step is "doing" at a time.
          if (status === "doing") progress.forEach((p, j) => p === "doing" && j !== i && (progress[j] = "todo"));
          progress[i] = status;
          // Starting a step again means the user's hold is over.
          this.store.updateRow(caseId, plan.id, { progress, ...(status === "doing" ? { held: undefined } : {}) } as Partial<ThreadRow>);
          this.emit({ type: "case", caseId });
          return `Step ${step} marked ${status}.`;
        },
        {
          name: "plan_step",
          description:
            "Mark a step of the approved plan (numbered from 1): doing, done, skipped, or yours (the user said they'll do it themselves).",
          schema: z.object({ step: z.number().int().min(1).max(8), status: z.enum(["doing", "done", "skipped", "yours"]) }),
        },
      ),
    };
  }

  /** Puts the approved plan on hold at the user's word; their next message lifts it. */
  private planHoldTool(caseId: string): GuardedTool {
    return {
      effect: "draft",
      tool: tool(
        async ({ reason }) => {
          const plan = lastApprovedPlan(this.store.thread(caseId));
          if (!plan) return "There's no approved plan to hold.";
          const progress = (plan.progress ?? []).map((p) => (p === "doing" ? ("todo" as const) : p));
          this.store.updateRow(caseId, plan.id, { held: reason, progress } as Partial<ThreadRow>);
          this.store.patchCase(caseId, { nextCheckAt: undefined });
          this.stalls.delete(caseId);
          this.emit({ type: "case", caseId });
          return "The plan is on hold. Don't continue it or schedule check-ins until the user writes again.";
        },
        {
          name: "plan_hold",
          description:
            "Stop working the approved plan because the user asked you to stop, wait, or said they'll handle things themselves. Nothing runs until they write again.",
          schema: z.object({ reason: z.string().max(120).describe("Short, in the user's terms, e.g. 'You're sending the email yourself'") }),
        },
      ),
    };
  }

  private caseTool(caseId: string): GuardedTool {
    return {
      effect: "draft",
      tool: tool(
        async (a) => {
          const patch: Partial<CaseRow> = {};
          if (a.title) patch.title = a.title;
          if (a.brand) {
            patch.brand = a.brand;
            const b = this.store.brands().find((x) => x.name.toLowerCase().startsWith(a.brand!.toLowerCase().split(" ")[0]));
            if (b) patch.allowedDomains = b.domains;
          }
          if (a.kind) patch.kind = a.kind;
          if (a.order_ref) patch.orderRef = a.order_ref;
          if (a.amount) patch.amount = a.amount;
          if (a.goal) patch.goal = a.goal.trim();
          if (a.stage !== undefined) patch.stage = a.stage;
          if (a.next_check_in_hours) patch.nextCheckAt = new Date(Date.now() + a.next_check_in_hours * 3600_000).toISOString();
          if (a.resolved) patch.status = "resolved";
          this.store.patchCase(caseId, patch);
          this.emit({ type: "state" });
          return "Case updated.";
        },
        {
          name: "case_update",
          description:
            "Set this case's title (short, e.g. 'Samsung TV warranty claim'), brand, kind, order number, amount (with ₹), goal (what done means, e.g. 'Full refund of ₹27,990' or 'Technician visit this week'; update it whenever it changes), escalation stage (0 support, 1 grievance officer, 2 public post, 3 consumer helpline, 4 e-Daakhil), when to check again, or mark it resolved once the user confirms.",
          schema: z.object({
            title: z.string().max(60).optional(),
            brand: z.string().max(60).optional(),
            kind: z.enum(["Warranty", "Refund", "Cancellation", "Replacement", "Other"]).optional(),
            order_ref: z.string().max(60).optional(),
            amount: z.string().max(30).optional(),
            goal: z.string().max(80).optional(),
            stage: z.number().int().min(0).max(4).optional(),
            next_check_in_hours: z.number().min(1).max(24 * 30).optional(),
            resolved: z.boolean().optional(),
          }),
        },
      ),
    };
  }

  private async tools(caseId: string, model?: ReturnType<typeof createModel>): Promise<GuardedTool[]> {
    const scope = { userId: this.userId, caseId, services: this.services(caseId), browser: { session: null } };
    const list = [...builtInTools(scope), this.caseTool(caseId), this.planStepTool(caseId), this.planHoldTool(caseId)];
    if (this.opts.composioTools || this.viaCloud || this.secrets.services.composio) {
      try {
        this.composio ??= this.opts.composioTools
          ? await this.opts.composioTools()
          : this.viaCloud
          ? await composioTools(this.cloud!.token, LOCAL_USER, this.store.p("files"), `${this.connectBase}/composio`)
          : await composioTools(this.secrets.services.composio!, this.userId, this.store.p("files"));
        list.push(...this.composio);
      } catch (e) {
        this.store.push(caseId, { type: "notice", tone: "error", text: `Couldn't load your apps from Composio: ${(e as Error).message}` });
      }
    }
    // Helpers that research in parallel, using the same read-only tools and the case's model.
    const helpers = model
      ? researchTool(model, list, {
          onUsage: (u) => this.store.recordUsage({ ...u, inr: costInr(this.modelIdFor(caseId), u), model: this.modelIdFor(caseId) }),
          onRun: (tasks) => this.helperRow(caseId, tasks),
        })
      : null;
    if (helpers) list.push(helpers);
    return list.map((g) => this.timed(caseId, g));
  }

  private stepsRow = new Map<string, string>(); // caseId -> current "tools" row id

  /** Shows a set of parallel helpers as one card and keeps each helper's row live. */
  private helperRow(caseId: string, tasks: { title: string; task: string }[]) {
    // The helpers' card comes after the steps so far; later steps start a new block below it.
    this.stepsRow.delete(caseId);
    const t0 = Date.now();
    const id = this.store.push(caseId, { type: "agents", helpers: tasks.map((t) => ({ title: t.title, task: t.task, status: "running" as const, tools: 0 })) }).id;
    this.emit({ type: "case", caseId });
    return (i: number, e: import("@reco/agent").HelperEvent) => {
      const row = this.store.thread(caseId).find((r) => r.id === id);
      if (!row || row.type !== "agents") return;
      const helpers = row.helpers.map((h, j) => {
        if (j !== i) return h;
        if (e.type === "tool") return { ...h, tools: h.tools + 1 };
        const secs = Math.round((Date.now() - t0) / 100) / 10;
        return e.type === "done" ? { ...h, status: "done" as const, secs, finding: e.text.slice(0, 4000) } : { ...h, status: "failed" as const, secs, finding: e.error };
      });
      this.store.updateRow(caseId, id, { helpers } as Partial<ThreadRow>);
      this.emit({ type: "case", caseId });
    };
  }

  /** Wraps a tool so each call shows up, timed, in the case's reasoning block. */
  private timed(caseId: string, g: GuardedTool): GuardedTool {
    const original = g.tool;
    const meta = toolLabel[original.name];
    if (["ask_user", "request_handoff", "propose_plan", "request_connector", "research"].includes(original.name)) {
      if (original.name !== "research") return g;
      // Counted, but shown as its own card (helperRow) rather than a step.
      const inner = original;
      return { ...g, tool: tool(async (args: Record<string, unknown>) => (this.store.recordTool("research"), inner.invoke(args)), { name: inner.name, description: inner.description, schema: (inner as StructuredToolInterface).schema as z.ZodObject<z.ZodRawShape> }) };
    }
    const wrapped = tool(
      async (args: Record<string, unknown>) => {
        this.store.recordTool(original.name);
        const step: ToolStepRow = {
          kind: meta?.kind ?? "mcp",
          label: meta?.label ?? original.name.replace(/_/g, " ").toLowerCase(),
          detail: meta?.detail?.(args)?.slice(0, 80),
          running: true,
        };
        let rowId = this.stepsRow.get(caseId);
        if (!rowId) {
          rowId = this.store.push(caseId, { type: "tools", title: "Working", steps: [] }).id;
          this.stepsRow.set(caseId, rowId);
        }
        const row = this.store.thread(caseId).find((r) => r.id === rowId) as Extract<ThreadRow, { type: "tools" }>;
        const steps = [...row.steps, step];
        this.store.updateRow(caseId, rowId, { steps } as Partial<ThreadRow>);
        this.emit({ type: "case", caseId });
        const t0 = Date.now();
        try {
          return await original.invoke(args);
        } finally {
          const now = this.store.thread(caseId).find((r) => r.id === rowId) as Extract<ThreadRow, { type: "tools" }>;
          const done = now.steps.map((s, i) => (i === steps.length - 1 ? { ...s, running: false, secs: Math.round((Date.now() - t0) / 100) / 10 } : s));
          this.store.updateRow(caseId, rowId!, { steps: done } as Partial<ThreadRow>);
          this.emit({ type: "case", caseId });
        }
      },
      { name: original.name, description: original.description, schema: (original as StructuredToolInterface).schema as z.ZodObject<z.ZodRawShape> },
    );
    return { ...g, tool: wrapped };
  }

  // Photos being described right now, by file id.
  private seeing = new Map<string, Promise<void>>();

  /** Has a vision-capable model the person already uses describe a photo (or a poor scan). */
  see(fileId: string): Promise<void> {
    const running = this.seeing.get(fileId);
    if (running) return running;
    const p = this.describe(fileId)
      .catch(() => {})
      .finally(() => this.seeing.delete(fileId));
    this.seeing.set(fileId, p);
    return p;
  }

  private async describe(fileId: string) {
    const f = this.store.file(fileId);
    if (!f) return;
    const img = await visionJpeg(readFileSync(this.store.p(f.path)), f.name);
    if (!img) return;
    const rank = (p: string) => (VISION_ORDER.includes(p) ? VISION_ORDER.indexOf(p) : VISION_ORDER.length);
    // A saved Sarvam key can also look through GLM 5.3 Flash, even when the case uses another Sarvam model.
    const saved = this.secrets.models.flatMap((m) => (m.provider === "sarvam" && !canSee(m) ? [{ ...m, model: "glm5.3-flash" }] : [m]));
    const cloud = this.onCloud ? this.cloudModelConfig() : null;
    // On Reco Cloud, its model (which reads photos) looks first; the person's own keys after.
    const candidates = [...(cloud ? [{ ...cloud, label: "Reco" }] : []), ...saved.filter(canSee).sort((a, b) => rank(a.provider) - rank(b.provider))];
    const url = `data:${img.mime};base64,${img.data.toString("base64")}`;
    for (const m of candidates) {
      try {
        const reply = await createModel(m).invoke(
          [new HumanMessage({ content: [{ type: "text", text: VISION_PROMPT }, { type: "image_url", image_url: { url } }] })],
          { signal: AbortSignal.timeout(60_000) },
        );
        const text = textOf(reply).trim();
        // A text-only model may answer without looking; don't keep that.
        if (text.length < 40 || /\b(can(no|')t|unable to|don't have the ability to) (see|view|process|access) (the |this |any )?(image|picture|photo)/i.test(text)) continue;
        const latest = this.store.file(fileId);
        if (!latest) return;
        const base = latest.text.replace(/\n\nWhat the image shows[\s\S]*$/, "");
        this.store.setFileText(fileId, `${base}\n\nWhat the image shows (described by ${m.label === "Reco" ? "Reco" : `${m.label ?? m.provider}, ${m.model}`}):\n${text}`);
        this.emit({ type: "case", caseId: latest.caseId });
        return;
      } catch {
        // This model can't take images (or failed): try the next one.
      }
    }
  }

  /** Before the agent reads a case's files: finish describing photos, and re-read files from older versions. */
  private async filesReady(caseId: string) {
    const files = this.store.files(caseId).filter((f) => f.origin === "you");
    for (const f of files) {
      if (!/^\((Image: |No text found in this PDF|Couldn't read this PDF)/.test(f.text)) continue;
      try {
        const r = await readFile(f.name, readFileSync(this.store.p(f.path)));
        this.store.setFileText(f.id, r.text);
        if (r.needsVision) void this.see(f.id);
      } catch {
        /* keep the old text */
      }
    }
    const pending = files.map((f) => this.seeing.get(f.id)).filter((p): p is Promise<void> => !!p);
    if (pending.length) await Promise.race([Promise.all(pending), new Promise((r) => setTimeout(r, 45_000))]);
  }

  // Reco Cloud: the signed-in person's session, handed over by the app. Kept in memory only.
  // The cloud worker sets its own service credential and the person it acts for in `headers`.
  private cloud: { url: string; token: string; headers?: Record<string, string> } | null = null;
  setCloud(s: { url: string; token: string; headers?: Record<string, string> } | null) {
    const next = s && s.url && s.token ? s : null;
    // Composio tools hold the token they were made with: remake them when it changes.
    if (next?.token !== this.cloud?.token && this.viaCloud) this.composio = null;
    const first = !this.cloud && !!next;
    this.cloud = next;
    if (first && !this.opts.onServer) void this.endOrphanSteel().catch(() => {});
  }
  /** A Steel session from reco-connect: its id and a short-lived connect link (never Reco's key). */
  private async steelSession(): Promise<{ id: string; websocketUrl: string; debugUrl: string; recKey: string; timeoutMs: number }> {
    const res = await fetch(`${this.connectBase}/browser/session`, { method: "POST", headers: { authorization: `Bearer ${this.cloud?.token ?? ""}`, "content-type": "application/json" }, body: "{}" });
    const j = (await res.json().catch(() => ({}))) as { id?: string; websocketUrl?: string; debugUrl?: string; recKey?: string; timeout?: number; error?: { message?: string } };
    if (!res.ok || !j.id || !j.websocketUrl) throw new Error(j.error?.message ?? `Couldn't start the cloud browser (${res.status})`);
    // Older reco-connect deployments don't say: they ask Steel for 15 minutes.
    return { id: j.id, websocketUrl: j.websocketUrl, debugUrl: j.debugUrl ?? "", recKey: j.recKey ?? "", timeoutMs: j.timeout || STEEL_MAX_MS };
  }

  /** The recording of a case's last cloud-browser session, as an HLS playlist (null until it's ready). */
  async recording(caseId: string, rowId?: string): Promise<string | null> {
    const rows = this.store.thread(caseId).filter((t): t is Extract<ThreadRow, { type: "browser" }> => t.type === "browser" && !!t.steel);
    const row = rowId ? rows.find((t) => t.id === rowId) : rows.at(-1);
    if (!row?.steel || !this.cloud) return null;
    const res = await fetch(`${this.connectBase}/browser/recording`, {
      method: "POST",
      headers: { authorization: `Bearer ${this.cloud.token}`, "content-type": "application/json" },
      body: JSON.stringify(row.steel),
    });
    return res.ok ? res.text() : null;
  }
  /**
   * Recordings, played through this Mac: Steel's playlist with each piece served from here. Pieces
   * are fetched ahead of playback, several at once, and kept for a few days, so playback starts fast,
   * 4× keeps up, and watching again is instant.
   */
  private playlists = new Map<string, { at: number; urls: string[]; text: string }>();
  private pieces = new Map<string, Promise<Buffer>>();
  private async playlist(caseId: string, rowId: string) {
    const hit = this.playlists.get(rowId);
    if (hit && Date.now() - hit.at < 60 * 60_000) return hit; // Steel's links last 6 hours
    const m3u8 = await this.recording(caseId, rowId);
    if (!m3u8) return null;
    const urls: string[] = [];
    // Each piece's link becomes "piece:<n>"; the server turns that into its own address.
    const text = m3u8
      .replace(/#EXT-X-MAP:URI="([^"]+)"/, (_m, u: string) => `#EXT-X-MAP:URI="piece:${urls.push(u) - 1}"`)
      .split("\n")
      .map((l) => (/^https:\/\//.test(l.trim()) ? `piece:${urls.push(l.trim()) - 1}` : l))
      .join("\n");
    const p = { at: Date.now(), urls, text };
    this.playlists.set(rowId, p);
    this.pruneRecordings();
    return p;
  }
  /** The recording's playlist, with "piece:<n>" in place of each piece's link. */
  async recordingPlaylist(caseId: string, rowId: string) {
    return (await this.playlist(caseId, rowId))?.text ?? null;
  }
  /** One piece of a recording, from the cache or Steel; the next few start downloading too. */
  async recordingPiece(caseId: string, rowId: string, n: number): Promise<Buffer | null> {
    const pl = await this.playlist(caseId, rowId);
    if (!pl || !Number.isInteger(n) || n < 0 || n >= pl.urls.length) return null;
    const get = (i: number) => {
      const file = this.store.p("recordings", rowId.replace(/[^a-zA-Z0-9-]/g, ""), String(i));
      if (existsSync(file)) return Promise.resolve(readFileSync(file));
      const key = `${rowId}:${i}`;
      let p = this.pieces.get(key);
      if (!p) {
        p = (async () => {
          const r = await fetch(pl.urls[i], { signal: AbortSignal.timeout(60_000) });
          if (!r.ok) throw new Error(`Recording piece ${i} (${r.status})`);
          const b = Buffer.from(await r.arrayBuffer());
          mkdirSync(dirname(file), { recursive: true });
          writeFileSync(`${file}.part`, b);
          renameSync(`${file}.part`, file);
          return b;
        })().finally(() => this.pieces.delete(key));
        this.pieces.set(key, p);
      }
      return p;
    };
    // Read ahead (the first piece is the header: also fetch the first few after it).
    for (let i = n + 1; i <= Math.min(n + 8, pl.urls.length - 1); i++) void get(i).catch(() => {});
    return get(n);
  }
  /** Recordings watched more than 3 days ago are removed from this Mac (Steel keeps the original). */
  private pruneRecordings() {
    const root = this.store.p("recordings");
    if (!existsSync(root)) return;
    for (const d of readdirSync(root)) {
      const p = join(root, d);
      try {
        if (Date.now() - statSync(p).mtimeMs > 3 * 86400_000) rmSync(p, { recursive: true, force: true });
      } catch {
        /* next time */
      }
    }
  }

  private async releaseSteel(id: string) {
    await fetch(`${this.connectBase}/browser/release`, { method: "POST", headers: { authorization: `Bearer ${this.cloud?.token ?? ""}`, "content-type": "application/json" }, body: JSON.stringify({ id }) }).catch(() => {});
  }

  /**
   * Each case's open Steel browser. A case keeps one browser across runs (so a form half filled
   * stays filled) and it's released once Reco is done: no browser step for a little while, the
   * case isn't running, and the person isn't taking a turn in it.
   */
  private steel = new Map<string, { browser: CdpBrowser; steelId: string; rowId: string; createdAt: number; lastUsed: number; maxMs: number; timer?: ReturnType<typeof setInterval> }>();
  private steelStarting = new Map<string, Promise<CdpBrowser>>();

  private steelFor(caseId: string): Promise<CdpBrowser> {
    const cur = this.steel.get(caseId);
    // Steel ends a session at 15 minutes: start a fresh one a little before that.
    if (cur && !cur.browser.dead && Date.now() - cur.createdAt < cur.maxMs - 2 * 60_000) {
      cur.lastUsed = Date.now();
      return Promise.resolve(cur.browser);
    }
    const starting = this.steelStarting.get(caseId);
    if (starting) return starting;
    const p = (async () => {
      if (cur) await this.endSteel(caseId);
      const s = this.store;
      const row = s.push(caseId, { type: "browser", site: "Cloud browser", status: "live", steps: [] });
      this.emit({ type: "case", caseId });
      let steel: Awaited<ReturnType<Runner["steelSession"]>>;
      try {
        steel = await this.steelSession();
      } catch (e) {
        s.updateRow(caseId, row.id, { status: "done" } as Partial<ThreadRow>);
        throw e;
      }
      s.updateRow(caseId, row.id, { live: steel.debugUrl, steel: { id: steel.id, key: steel.recKey } } as Partial<ThreadRow>);
      this.emit({ type: "case", caseId });
      const browser = cdpBrowser({
        bin: findAgentBrowser()!,
        cdpUrl: steel.websocketUrl,
        session: `reco-steel-${caseId}`,
        live: steel.debugUrl,
        onPage: (url) => {
          s.updateRow(caseId, row.id, { site: hostOf(url) } as Partial<ThreadRow>);
          this.emit({ type: "case", caseId });
        },
      });
      const entry = { browser, steelId: steel.id, rowId: row.id, createdAt: Date.now(), lastUsed: Date.now(), maxMs: steel.timeoutMs || STEEL_MAX_MS, timer: undefined as ReturnType<typeof setInterval> | undefined };
      this.noteSteel(steel.id, true);
      // A failing check must never take the runner down (an unhandled rejection would).
      entry.timer = setInterval(() => void this.maybeEndSteel(caseId).catch((e) => console.error("[steel]", (e as Error).message)), 15_000);
      entry.timer.unref?.();
      this.steel.set(caseId, entry);
      return browser;
    })().finally(() => this.steelStarting.delete(caseId));
    this.steelStarting.set(caseId, p);
    return p;
  }

  /**
   * The case's browser as a run sees it. Each step goes to the case's current browser: if the one
   * the run started with was released (idle, or Steel's time limit), a new one starts and the agent
   * is told to open the page again instead of acting on a page that's gone.
   */
  private tracked(caseId: string, first: CdpBrowser): CdpBrowser {
    let current = first;
    const restarted =
      "The cloud browser restarted (a session lasts a limited time), so the page you had open is gone. Open it again with browser_open and redo any fields that weren't submitted.";
    const use = async () => {
      const e = this.steel.get(caseId);
      if (e?.browser === current && !current.dead) {
        e.lastUsed = Date.now();
        return { b: current, fresh: false };
      }
      const b = await this.steelFor(caseId);
      const fresh = b !== current;
      current = b;
      return { b, fresh };
    };
    const done = <T>(p: Promise<T>) =>
      p.finally(() => {
        const e = this.steel.get(caseId);
        if (e) e.lastUsed = Date.now();
      });
    const step = async (fn: (b: CdpBrowser) => Promise<string>) => {
      const { b, fresh } = await use();
      return fresh ? restarted : done(fn(b));
    };
    return {
      open: async (url) => done((await use()).b.open(url)),
      snapshot: () => step((b) => b.snapshot()),
      fill: (ref, v) => step((b) => b.fill(ref, v)),
      click: (ref) => step((b) => b.click(ref)),
      upload: (ref, path) => current.upload(ref, path),
      liveUrl: () => current.liveUrl(),
      shot: (file) => current.shot(file),
      typeFocused: (v) => done(current.typeFocused(v)),
      pointer: (e) => done(current.pointer(e)),
      keys: (e) => done(current.keys(e)),
      get dead() {
        return current.dead;
      },
      // A run finishing doesn't end the browser; the idle check does.
      close: async () => {},
    };
  }

  /** Release the case's browser once nothing needs it. */
  private async maybeEndSteel(caseId: string) {
    const e = this.steel.get(caseId);
    if (!e) return;
    const idle = Date.now() - e.lastUsed;
    const c = this.store.case(caseId);
    const over = Date.now() - e.createdAt >= e.maxMs;
    const done = !c || c.status === "resolved" || c.paused;
    if (over || e.browser.dead || done) return this.endSteel(caseId);
    // Waiting on the person mid-task (their turn in the browser, an approval to submit, a question):
    // keep the page as it is for a while, so a filled form is still there when they answer.
    const waiting = this.store.thread(caseId).some((r) => (r.type === "handoff" || r.type === "approval" || r.type === "question") && r.status === "pending");
    const limit = this.running.has(caseId) ? STEEL_IDLE_RUNNING_MS : waiting ? STEEL_WAIT_MS : STEEL_IDLE_MS;
    if (idle >= limit) await this.endSteel(caseId);
  }

  /** Release the case's Steel browser now and mark its card finished (its recording follows). */
  async endSteel(caseId: string) {
    const e = this.steel.get(caseId);
    if (!e) return;
    this.steel.delete(caseId);
    if (e.timer) clearInterval(e.timer);
    await e.browser.close().catch(() => {});
    await this.releaseSteel(e.steelId);
    this.noteSteel(e.steelId, false);
    if (!this.store.case(caseId)) return; // the case was deleted
    this.store.updateRow(caseId, e.rowId, { status: "done", live: undefined } as Partial<ThreadRow>);
    this.emit({ type: "case", caseId });
  }

  /**
   * Open Steel sessions, on disk: if Reco quits, crashes or restarts, the next start releases them
   * even when their case is gone.
   */
  private noteSteel(id: string, open: boolean) {
    const file = this.store.p("steel-open.json");
    let ids: string[] = [];
    try {
      ids = JSON.parse(readFileSync(file, "utf8"));
    } catch {
      /* none yet */
    }
    ids = open ? [...new Set([...ids, id])] : ids.filter((x) => x !== id);
    writeFileSync(file, JSON.stringify(ids));
  }

  /** Steel browsers this Mac left open (Reco quit or restarted): release them, close their cards. */
  private async endOrphanSteel() {
    let ids: string[] = [];
    try {
      ids = JSON.parse(readFileSync(this.store.p("steel-open.json"), "utf8"));
    } catch {
      /* none */
    }
    const mine = new Set([...this.steel.values()].map((e) => e.steelId));
    for (const id of ids.filter((x) => !mine.has(x))) {
      await this.releaseSteel(id);
      this.noteSteel(id, false);
    }
    for (const c of this.store.cases()) {
      for (const r of this.store.thread(c.id)) {
        if (r.type !== "browser" || r.status !== "live" || this.steel.get(c.id)?.rowId === r.id) continue;
        if (r.steel?.id) await this.releaseSteel(r.steel.id);
        this.store.updateRow(c.id, r.id, { status: "done", live: undefined } as Partial<ThreadRow>);
      }
    }
  }

  /** The case's open cloud browser, if it has one (for the Browser panel). */
  cloudBrowser(caseId: string): CdpBrowser | null {
    const e = this.steel.get(caseId);
    return e && !e.browser.dead ? e.browser : null;
  }

  /** Reco Cloud connectors (Composio, search, storage) through reco-connect, for a signed-in person. */
  private get viaCloud() {
    // On Reco's own server (the 24/7 worker) Reco's keys are right here: no proxy.
    if (this.opts.onServer) return false;
    return (this.store.settings().keysMode ?? "cloud") === "cloud" && !!this.cloud;
  }
  private get connectBase() {
    return this.cloud ? this.cloud.url.replace(/\/reco-cloud\/v1\/?$/, "/reco-connect") : "";
  }
  /** A Composio client: Reco's (through the proxy) on Reco Cloud, else the person's own key. */
  private async composioClient() {
    if (this.opts.composioClient) return (await this.opts.composioClient()) as unknown as InstanceType<typeof import("@composio/core").Composio> | null;
    const { Composio } = await import("@composio/core");
    if (this.viaCloud)
      return new Composio({
        apiKey: this.cloud!.token,
        baseURL: `${this.connectBase}/composio`,
        // Supabase lets a call into a function only with the session as Authorization.
        defaultHeaders: { Authorization: `Bearer ${this.cloud!.token}` },
        allowTracking: false,
      });
    const key = this.secrets.services.composio;
    return key ? new Composio({ apiKey: key }) : null;
  }
  /** Reco Cloud's model, reached through the reco-cloud function with the person's own token. */
  private cloudModelConfig(): ModelConfig | null {
    return this.cloud ? { provider: "custom", model: "glm5.3-flash", apiKey: this.cloud.token, baseUrl: this.cloud.url, headers: this.cloud.headers } : null;
  }
  private get onCloud() {
    return this.store.settings().modelsMode === "cloud";
  }

  /** The case's model: "provider/model" (any model of a saved provider), "provider", or the default. */
  private model(c: CaseRow) {
    if (this.onCloud) {
      const cfg = this.cloudModelConfig();
      return cfg ? createModel(cfg) : null;
    }
    const [provider, ...rest] = (c.model ?? "").split("/");
    const m = this.secrets.models.find((x) => x.provider === provider) ?? this.secrets.models[0];
    if (!m) return null;
    const override = m.provider === provider ? rest.join("/") : "";
    return createModel(override ? { ...m, model: override } : m);
  }

  /** Start a new case from the user's first message. */
  /** Adds a file the person sent (app or Telegram): limits, reading, photo description. */
  async addUpload(caseId: string, name: string, bytes: Buffer): Promise<{ id: string; name: string }> {
    const blocked = uploadBlocked(bytes.length, this.store.files(caseId).length, this.store.files().reduce((n, f) => n + f.size, 0));
    if (blocked) throw new Error(blocked);
    const { kind, text, needsVision } = await readFile(name, bytes);
    const row = this.store.addFile(caseId, name, bytes, { kind, origin: "you", text });
    if (needsVision) void this.see(row.id);
    return { id: row.id, name: row.name };
  }

  createCase(text: string, fileIds: string[] = [], model?: string): CaseRow {
    const now = new Date().toISOString();
    const c: CaseRow = {
      id: crypto.randomUUID().slice(0, 12),
      title: text.split(/[.\n]/)[0].slice(0, 60) || "New case",
      brand: "",
      kind: "Other",
      status: "working",
      stage: 0,
      allowedRecipients: [],
      allowedDomains: [],
      createdAt: now,
      updatedAt: now,
      ...(model ? { model } : {}),
    };
    this.store.saveCase(c);
    for (const f of fileIds) this.reassignFile(f, c.id);
    this.store.push(c.id, { type: "user", text, fileIds });
    this.store.recordChars("user", text.length);
    this.emit({ type: "state" });
    void this.run(c.id, { message: text });
    return c;
  }

  private reassignFile(fileId: string, caseId: string) {
    this.store.moveFile(fileId, caseId);
  }

  message(caseId: string, text: string, fileIds: string[] = []) {
    for (const f of fileIds) this.reassignFile(f, caseId);
    const thread = this.store.thread(caseId);
    this.store.push(caseId, { type: "user", text, fileIds });
    this.store.recordChars("user", text.length);

    // Writing while Reco waits on questions answers them: the open questions are hidden and the
    // agent resumes with what the user wrote.
    const open = thread.filter((r) => r.type === "question" && r.status === "pending");
    if (open.length) {
      for (const q of open) this.store.updateRow(caseId, q.id, { status: "skipped", waiting: false } as Partial<ThreadRow>);
      this.emit({ type: "case", caseId });
      const answer = `(The user didn't pick an option. They wrote instead:) ${text}`;
      return { queued: this.enqueue(caseId, { resume: { answer, fileIds } }) };
    }

    // Writing while a plan waits is a change request: Reco revises the plan.
    const plan = thread.find((r) => r.type === "plan" && r.status === "pending");
    if (plan) {
      this.store.updateRow(caseId, plan.id, { status: "changes", note: text } as Partial<ThreadRow>);
      this.emit({ type: "case", caseId });
      return { queued: this.enqueue(caseId, { resume: { approved: false, args: { note: text } } }) };
    }

    // Writing while an approval waits means "not this": decline it, then read the message.
    const approval = thread.find((r) => r.type === "approval" && r.status === "pending");
    if (approval) {
      this.store.updateRow(caseId, approval.id, { status: "declined" } as Partial<ThreadRow>);
      this.enqueue(caseId, { resume: { approved: false } });
      this.emit({ type: "case", caseId });
      return { queued: this.enqueue(caseId, { message: text }) };
    }

    // Reco is working: it reads this at its next step (Queued, then Seen).
    if (this.running.has(caseId)) {
      const row = [...this.store.thread(caseId)].reverse().find((r) => r.type === "user");
      if (row) {
        this.store.updateRow(caseId, row.id, { delivery: "queued" } as Partial<ThreadRow>);
        this.inbox.set(caseId, [...(this.inbox.get(caseId) ?? []), { rowId: row.id, text }]);
      }
      this.emit({ type: "case", caseId });
      return { queued: true };
    }
    this.emit({ type: "case", caseId });
    return { queued: this.enqueue(caseId, { message: text }) };
  }

  answer(caseId: string, rowId: string, answer: string, fileIds: string[] = []) {
    const thread = this.store.thread(caseId);
    const row = thread.find((r) => r.id === rowId);
    if (!row || row.type !== "question" || row.status !== "pending") throw new Error("That question was already answered");
    for (const f of fileIds) this.reassignFile(f, caseId);
    // Questions asked together can be answered in any order; the agent resumes on the one it's
    // paused on and picks up the others' saved answers as it reaches them.
    const head = thread.find((r) => r.type === "question" && r.waiting && r.status === "pending");
    this.store.updateRow(caseId, rowId, { answer, fileIds, status: "answered", waiting: false } as Partial<ThreadRow>);
    if (!head || head.id === rowId) return void this.enqueue(caseId, { resume: { answer, fileIds } });
    // Paused on a question the app can't show (no text, from an older model reply): skip it so
    // the answers the user did give carry the case forward instead of leaving it stuck.
    if (head.type === "question" && (!head.question?.trim() || head.question === "undefined")) {
      this.store.updateRow(caseId, head.id, { status: "skipped", waiting: false } as Partial<ThreadRow>);
      return void this.enqueue(caseId, { resume: { answer: "(Not answered: that question had no text.)" } });
    }
    this.emit({ type: "case", caseId });
  }

  decide(caseId: string, rowId: string, approved: boolean, args?: Record<string, unknown>) {
    const row = this.store.thread(caseId).find((r) => r.id === rowId);
    if (!row || row.type !== "approval" || row.status !== "pending") throw new Error("Nothing to approve");
    this.store.updateRow(caseId, rowId, { status: approved ? "approved" : "declined", ...(args ? { args } : {}) } as Partial<ThreadRow>);
    // An approved email or DM pins its recipients to the case, so follow-ups to them don't ask again.
    const to = approved ? recipientsOf(row.tool, { ...row.args, ...(args ?? {}) }) : [];
    if (to.length) {
      const c = this.store.case(caseId)!;
      this.store.patchCase(caseId, { allowedRecipients: [...new Set([...c.allowedRecipients, ...to])] });
    }
    if (approved && row.channel === "browser" && typeof row.args.page_url === "string") {
      const c = this.store.case(caseId)!;
      this.store.patchCase(caseId, { allowedDomains: [...new Set([...c.allowedDomains, hostOf(row.args.page_url)])] });
    }
    this.enqueue(caseId, { resume: { approved, args } });
  }

  /** The user connected the app Reco asked for (or said not now). */
  connected(caseId: string, rowId: string, connected: boolean) {
    const row = this.store.thread(caseId).find((r) => r.id === rowId);
    if (!row || row.type !== "connect" || row.status !== "pending") throw new Error("Already done");
    this.store.updateRow(caseId, rowId, { status: connected ? "connected" : "skipped" } as Partial<ThreadRow>);
    this.enqueue(caseId, { resume: { approved: connected } });
  }

  /** Approve the plan (optionally edited), or send it back with a note. */
  plan(caseId: string, rowId: string, approved: boolean, edited?: string, note?: string) {
    const row = this.store.thread(caseId).find((r) => r.id === rowId);
    if (!row || row.type !== "plan" || row.status !== "pending") throw new Error("That plan was already decided");
    // What the user asked for shows in the conversation like any other message.
    if (!approved && note) this.store.push(caseId, { type: "user", text: note, fileIds: [] });
    const changed = edited?.trim() && edited.trim() !== (row.plan ?? "").trim() ? edited.trim() : undefined;
    this.store.updateRow(caseId, rowId, { status: approved ? "approved" : "changes", ...(changed ? { plan: changed } : {}), ...(note ? { note } : {}) } as Partial<ThreadRow>);
    // The person edited the goal in the plan: that's the case's goal now.
    const goal = approved && changed ? goalOf(changed) : undefined;
    if (goal) {
      this.store.patchCase(caseId, { goal });
      this.emit({ type: "state" });
    }
    this.enqueue(caseId, { resume: { approved, args: { ...(changed ? { plan: changed } : {}), ...(note ? { note } : {}) } } });
  }

  handBack(caseId: string, rowId: string) {
    this.store.updateRow(caseId, rowId, { status: "done" } as Partial<ThreadRow>);
    this.enqueue(caseId, { resume: { handedBack: true } });
  }

  /**
   * Books the next chase for an open case that has nothing else lined up. Skipped when it's resolved,
   * paused, waiting on the user (a question, approval, handoff or "yours" step) or on hold.
   */
  private keepChasing(caseId: string) {
    const c = this.store.case(caseId);
    if (!c || c.status === "resolved" || c.status === "needs_you" || c.paused || c.nextCheckAt) return;
    const thread = this.store.thread(caseId);
    const plan = lastApprovedPlan(thread);
    if (plan?.held || plan?.progress?.includes("yours")) return;
    // Only once there's something to chase: a goal, or a plan the user approved.
    if (!c.goal && !plan) return;
    this.store.patchCase(caseId, { nextCheckAt: new Date(Date.now() + CHASE_HOURS * 3600_000).toISOString() });
    this.emit({ type: "state" });
  }

  private mailCheckedAt = 0;
  private mailBusy = false;

  /**
   * Watches Gmail for new mail from the brands of open cases, every few minutes, without the AI.
   * A new email wakes its case at once, and Reco handles it: reads it, gathers what the brand asked
   * for, asks the person only for what's missing, and replies in the thread.
   */
  async watchMail() {
    if (this.mailBusy || Date.now() - this.mailCheckedAt < MAIL_EVERY_MS) return;
    this.mailCheckedAt = Date.now();
    if (this.store.settings().paused) return;
    const open = this.store.cases().filter((c) => c.status !== "resolved" && !c.paused);
    // Who counts as the brand: the case's approved domains and addresses.
    const senders = new Map<string, string>();
    for (const c of open) {
      for (const d of c.allowedDomains) senders.set(d.toLowerCase().replace(/^@/, ""), c.id);
      for (const a of c.allowedRecipients) senders.set(a.toLowerCase().replace(/^@/, ""), c.id);
    }
    if (!senders.size) return;
    this.mailBusy = true;
    try {
      const composio = await this.composioClient().catch(() => null);
      if (!composio) return;
      const from = [...senders.keys()].slice(0, 25).map((s) => `from:${s}`).join(" OR ");
      const res = (await composio.tools.execute("GMAIL_FETCH_EMAILS", {
        userId: this.userId,
        arguments: { query: `newer_than:3d -from:me (${from})`, max_results: 20, include_payload: false, verbose: false },
        dangerouslySkipVersionCheck: true,
      })) as { successful?: boolean; data?: { messages?: MailMeta[] } };
      const seen = new Set(this.store.mailSeen());
      const fresh = (res.data?.messages ?? []).filter((m) => m.messageId && !seen.has(m.messageId));
      for (const m of fresh) {
        seen.add(m.messageId);
        const addr = (m.sender.match(/<([^>]+)>/)?.[1] ?? m.sender).trim().toLowerCase();
        const domain = addr.split("@")[1] ?? "";
        const caseId = senders.get(addr) ?? [...senders.entries()].find(([k]) => domain === k || domain.endsWith(`.${k}`))?.[1];
        const c = caseId ? this.store.case(caseId) : undefined;
        if (!c) continue;
        // Only mail that arrived after the case last moved: older mail Reco has already seen in the case.
        const lastRow = this.store.thread(c.id).filter((t) => t.type === "agent" || t.type === "user").at(-1);
        const at = Number(m.messageTimestamp) ? new Date(Number(m.messageTimestamp)).getTime() : Date.parse(m.messageTimestamp ?? "");
        if (lastRow && at && at < Date.parse(lastRow.at)) continue;
        this.store.push(c.id, { type: "notice", tone: "info", text: `New email from ${m.sender.replace(/<[^>]+>/, "").trim() || addr}: “${m.subject ?? "(no subject)"}”` });
        this.store.patchCase(c.id, { nextCheckAt: undefined });
        this.emit({ type: "case", caseId: c.id });
        this.background(this.run(c.id, {
          message:
            `A new email just arrived from ${addr}: "${m.subject ?? ""}" (thread ${m.threadId}). Handle it now, without waiting to be asked. ` +
            `Read the whole message with GMAIL_FETCH_MESSAGE_BY_THREAD_ID. If the brand asks for details or documents (order or invoice number, photos, serial number, address, bank details for a refund), ` +
            `take what you already have from the case files, earlier emails and memory; ask the user with ask_user (accept_files for documents) only for what's missing, all in one go; ` +
            `then reply in the same thread with GMAIL_REPLY_TO_THREAD, attaching the files. If they made an offer or settlement, bring it to the user with your recommendation. ` +
            `If they resolved it, tell the user and ask them to confirm. Then update the plan and the case's goal and next check.`,
        }));
      }
      this.store.saveMailSeen([...seen]);
    } catch (e) {
      console.error("[mail]", (e as Error).message.slice(0, 200));
    } finally {
      this.mailBusy = false;
    }
  }

  /** Periodic wake-up: cases whose next check is due run again. */
  tick() {
    void this.syncFiles();
    void this.watchMail();
    const now = new Date().toISOString();
    for (const c of this.store.cases()) {
      // Stuck on a question with no text while every visible question is answered: move on.
      if (!this.running.has(c.id) && c.status === "needs_you") {
        const t = this.store.thread(c.id);
        const head = t.find((r) => r.type === "question" && r.waiting && r.status === "pending");
        const blank = head?.type === "question" && (!head.question?.trim() || head.question === "undefined");
        const otherOpen = t.some((r) => r !== head && (r.type === "question" || r.type === "approval" || r.type === "plan" || r.type === "connect" || r.type === "handoff") && r.status === "pending");
        if (head && blank && !otherOpen) {
          this.store.updateRow(c.id, head.id, { status: "skipped", waiting: false } as Partial<ThreadRow>);
          void this.run(c.id, { resume: { answer: "(Not answered: that question had no text.)" } });
          continue;
        }
      }
      if (c.status === "waiting" && c.nextCheckAt && c.nextCheckAt <= now && !this.running.has(c.id) && !this.opts.elsewhere?.(c.id)) {
        this.store.patchCase(c.id, { nextCheckAt: undefined });
        void this.run(c.id, { message: scheduledCheck(c) });
      }
    }
  }

  /** Inputs that waited while a cloud run had the case: run them now that it's back. */
  resumeWaiting(caseId: string) {
    const q = this.queue.get(caseId);
    if (!q?.length || this.running.has(caseId) || this.opts.elsewhere?.(caseId)) return;
    const [next, ...rest] = q;
    this.queue.set(caseId, rest);
    void this.run(caseId, next);
  }

  /**
   * The cloud worker's entry: one scheduled check of a case, awaited until the case is idle again
   * (follow-up runs, queued inputs and background learning included). Returns what it ended as.
   */
  async chase(caseId: string, timeoutMs = 12 * 60_000): Promise<CaseRow | undefined> {
    const c = this.store.case(caseId);
    if (!c) return undefined;
    this.store.patchCase(caseId, { nextCheckAt: undefined });
    const done = this.run(caseId, { message: scheduledCheck(c) });
    this.background(done);
    await this.idle(caseId, timeoutMs);
    return this.store.case(caseId);
  }

  /** Waits until no case is running and nothing is queued or pending (cloud sessions). */
  async idleAll(timeoutMs: number) {
    const until = Date.now() + timeoutMs;
    let quiet = 0;
    while (Date.now() < until && quiet < 2) {
      if (this.pending.size) await Promise.race([Promise.all(this.pending), new Promise((r) => setTimeout(r, 1000))]);
      else await new Promise((r) => setTimeout(r, 50));
      const queued = [...this.queue.values()].some((q) => q.length);
      quiet = !this.running.size && !this.pending.size && !queued && !this.mailBusy ? quiet + 1 : 0;
    }
    return quiet >= 2;
  }

  // Work that outlives a run's own promise (learning, follow-up runs), so chase() can wait for it.
  private pending = new Set<Promise<unknown>>();
  private background(p: Promise<unknown>) {
    const t = p.catch(() => {}).finally(() => this.pending.delete(t));
    this.pending.add(t);
  }
  private async idle(caseId: string, timeoutMs: number) {
    const until = Date.now() + timeoutMs;
    // A run starts its follow-up synchronously from its finally block, so "not running and nothing
    // pending" twice in a row means the case is really done.
    let quiet = 0;
    while (Date.now() < until && quiet < 2) {
      if (this.pending.size) await Promise.race([Promise.all(this.pending), new Promise((r) => setTimeout(r, 1000))]);
      else await new Promise((r) => setTimeout(r, 50));
      quiet = !this.running.has(caseId) && !this.pending.size && !this.queue.get(caseId)?.length ? quiet + 1 : 0;
    }
    if (quiet < 2) throw new Error("The cloud run took too long and was stopped.");
  }

  /** The vault this runner uses: the Mac's Keychain values, or the cloud's names-only stand-in. */
  private get vault(): Vault {
    return this.opts.vault ?? memoryVault(this.secrets.vault);
  }

  private async run(caseId: string, input: { message: string } | { resume: Resume }) {
    // Never drop an input: if this case is mid-run, it goes next. A case a cloud run is working
    // on waits the same way, and carries on once that run hands it back (resumeWaiting).
    if (this.running.has(caseId) || this.opts.elsewhere?.(caseId)) {
      this.queue.set(caseId, [...(this.queue.get(caseId) ?? []), input]);
      return;
    }
    const c = this.store.case(caseId);
    if (!c) return;
    // This device has the vault: a step that waited for it can run now.
    if (c.waitForMac && !this.vault.elsewhere) this.store.patchCase(caseId, { waitForMac: false });
    const model = this.model(c);
    if (!model) {
      this.store.push(caseId, {
        type: "notice",
        tone: "error",
        text: this.onCloud ? "Sign in to Reco to use Reco Cloud, then send your message again." : "Add an AI model in Settings → Models to start.",
      });
      this.store.patchCase(caseId, { status: "needs_you" });
      this.emit({ type: "state" });
      return;
    }

    this.running.add(caseId);
    let followUp: { resume: Resume } | { message: string } | null = null;
    this.store.patchCase(caseId, { status: "working" });
    this.emit({ type: "state" });
    this.stepsRow.delete(caseId);

    try {
      const graph = buildCaseGraph({
        model,
        tools: await this.tools(caseId, model),
        services: this.services(caseId),
        checkpointer: this.saver,
        vault: this.vault,
        testingLocks: true,
        onNeedsDevice: async (id) => {
          // Due at once, for the Mac: the cloud skips it while it waits, the Mac runs it when it's on.
          this.store.patchCase(id, { waitForMac: true, nextCheckAt: new Date().toISOString() });
          this.emit({ type: "state" });
        },
      });
      const runKey = crypto.randomUUID();
      const cfg = { configurable: { thread_id: caseId, reco_run: runKey }, recursionLimit: 4 * MAX_MODEL_STEPS };
      const before = (await graph.getState(cfg)).values?.messages?.length ?? 0;
      const payload =
        "resume" in input
          ? new Command({ resume: input.resume })
          : { userId: this.userId, caseId, messages: [{ role: "user", content: input.message }] };

      // Stream the reply text to the app as it's written; Send now aborts the model call.
      const ac = new AbortController();
      this.aborts.set(caseId, ac);
      let streamed = "";
      let streamId = "";
      let lastEmit = 0;
      const stream = await graph.stream(payload as never, { ...cfg, signal: ac.signal, streamMode: "messages" });
      for await (const item of stream as AsyncIterable<[BaseMessage, { langgraph_node?: string }]>) {
        const [chunk, meta] = item;
        if (meta?.langgraph_node !== "agent" || chunk.getType?.() === "human") continue;
        const piece = typeof chunk.content === "string" ? chunk.content : "";
        if (!piece) continue;
        if (chunk.id && chunk.id !== streamId) {
          streamId = chunk.id;
          streamed = "";
        }
        streamed += piece;
        if (Date.now() - lastEmit > 60) {
          lastEmit = Date.now();
          this.emit({ type: "stream", caseId, text: streamed });
        }
      }
      this.emit({ type: "stream", caseId, text: "" });

      const st = await graph.getState(cfg);
      const msgs = (st.values.messages ?? []) as BaseMessage[];
      const files = this.store.files(caseId);
      for (const m of msgs.slice(before)) {
        if (m instanceof AIMessage || m.getType?.() === "ai") {
          const t = textOf(m).trim();
          if (!t) continue;
          const parsed = splitSources(t);
          // A source that names one of the case's files gets an excerpt from the file itself.
          parsed.sources = parsed.sources?.map((src) => {
            if (src.excerpt) return src;
            const f = files.find((x) => x.name.toLowerCase().startsWith(src.title.toLowerCase().slice(0, 14)));
            return f ? { ...src, excerpt: f.text.replace(/^#.*$/m, "").replace(/\s+/g, " ").trim().slice(0, 220) } : src;
          });
          this.store.push(caseId, { type: "agent", ...parsed });
          this.store.recordChars("reco", t.length);
        }
      }

      const pauses = st.tasks.flatMap((t) => t.interrupts.map((i) => i.value as Pause));
      const p = pauses[0];
      if (p?.type === "question") {
        const b = p.batch;
        const find = () => this.store.thread(caseId).find((r) => r.type === "question" && b && r.batch === b.id && r.batchIndex === b.index);
        let row = find();
        if (b && !row) {
          // First question of a set: show the whole set now.
          for (const [i, q] of b.all.entries()) {
            if (i < b.index) continue;
            this.store.push(caseId, { type: "question", ...q, status: "pending", batch: b.id, batchIndex: i });
          }
          row = find();
        }
        if (!row) row = this.store.push(caseId, { type: "question", question: p.question, why: p.why, options: p.options, acceptFiles: p.acceptFiles, status: "pending" });
        if (row.type === "question" && row.status === "answered") {
          // Already answered while the agent was on an earlier question: carry straight on.
          followUp = { resume: { answer: row.answer ?? "", fileIds: row.fileIds ?? [] } };
        } else if (row.type === "question" && row.status === "skipped") {
          followUp = { resume: { answer: "(Not answered: the user wrote a message instead, see above.)" } };
        } else this.store.updateRow(caseId, row.id, { waiting: true } as Partial<ThreadRow>);
      } else if (p?.type === "approval") {
        this.store.push(caseId, { type: "approval", tool: p.tool, channel: channelOf(p.tool), title: approvalTitle(p.tool), args: p.args, reason: p.reason, status: "pending" });
      } else if (p?.type === "handoff") {
        this.store.push(caseId, { type: "handoff", reason: p.reason, status: "pending" });
      } else if (p?.type === "connect") {
        this.store.push(caseId, { type: "connect", toolkit: p.toolkit, reason: p.reason, status: "pending" });
      } else if (p?.type === "plan") {
        this.store.push(caseId, { type: "plan", title: p.title, plan: p.plan, steps: p.steps, progress: p.steps.map(() => "todo" as const), status: "pending" });
        // The plan's Goal becomes the case's goal, so it follows every new plan.
        const goal = goalOf(p.plan);
        if (goal) this.store.patchCase(caseId, { goal });
      }

      // The run used all its steps mid-task: carry on in a fresh run instead of telling the user
      // it stopped. At most 5 in a row, so a loop can't spend without end.
      const budget = st.values.budget as { run: string; n: number } | undefined;
      if (!p && !followUp && budget?.run === runKey && budget.n >= MAX_MODEL_STEPS) {
        const n = (this.extensions.get(caseId) ?? 0) + 1;
        this.extensions.set(caseId, n);
        if (n <= 5) followUp = { message: "Continue where you left off. Don't repeat what's already done." };
        else {
          this.extensions.delete(caseId);
          this.store.push(caseId, { type: "notice", tone: "info", text: "Reco has worked on this for a long stretch, so it paused here. Send a message to carry on." });
        }
      } else this.extensions.delete(caseId);

      const now = this.store.case(caseId)!;
      if (now.status !== "resolved" && !followUp) this.store.patchCase(caseId, { status: p ? "needs_you" : "waiting" });
      // An approved plan with steps left, no question pending and no check-in scheduled: carry on
      // shortly instead of stalling. Stops after 3 tries in a row without progress.
      if (!p && !followUp && now.status !== "resolved" && !now.nextCheckAt) {
        const plan = lastApprovedPlan(this.store.thread(caseId));
        const waitingOnUser = !!plan?.held || !!plan?.progress?.includes("yours");
        const left = waitingOnUser ? null : planLeft(this.store.thread(caseId));
        if (left !== null && left > 0) {
          const prev = this.stalls.get(caseId);
          const tries = prev && prev.left === left ? prev.tries + 1 : 1;
          this.stalls.set(caseId, { left, tries });
          // Carry on once more if a run ended with steps left; if it made no progress, stop asking.
          if (tries <= 1) this.store.patchCase(caseId, { nextCheckAt: new Date(Date.now() + 2 * 60_000).toISOString() });
        } else this.stalls.delete(caseId);
      }
      // Chase the goal: an open case never goes quiet. Nothing pending from the user, not on hold
      // and no check-in booked: come back to it, so it keeps moving until the goal is met.
      if (!p && !followUp) this.keepChasing(caseId);
      // A finished step (not waiting on the user): learn from it, in the background.
      if (!p && this.store.settings().memoryAuto) this.background(this.learn(caseId, model, msgs));
    } catch (e) {
      this.emit({ type: "stream", caseId, text: "" });
      // Send now stopped this run on purpose: no error. The cleanup below starts the next run
      // with the waiting message.
      if (this.aborts.get(caseId)?.signal.aborted) return;
      const msg = (e as Error).message ?? String(e);
      this.store.push(caseId, { type: "notice", tone: "error", text: friendlyError(msg) });
      this.store.patchCase(caseId, { status: "needs_you" });
    } finally {
      const rowId = this.stepsRow.get(caseId);
      if (rowId) {
        const row = this.store.thread(caseId).find((r) => r.id === rowId) as Extract<ThreadRow, { type: "tools" }> | undefined;
        if (row) this.store.updateRow(caseId, rowId, { title: row.steps.length > 1 ? "Gathered context" : row.steps[0]?.label ?? "Worked" } as Partial<ThreadRow>);
      }
      this.running.delete(caseId);
      if (this.stopped.delete(caseId)) {
        this.aborts.delete(caseId);
        this.store.push(caseId, { type: "notice", tone: "info", text: "Stopped. Send a message when you want Reco to carry on." });
        this.store.patchCase(caseId, { status: "needs_you" });
        this.emit({ type: "state" });
        this.emit({ type: "case", caseId });
        return;
      }
      this.emit({ type: "state" });
      this.emit({ type: "case", caseId });
      if (followUp) {
        this.background(this.run(caseId, followUp));
        return;
      }
      this.aborts.delete(caseId);
      const left = this.takeInbox(caseId);
      if (left.length) this.queue.set(caseId, [...(this.queue.get(caseId) ?? []), { message: left.join("\n\n") }]);
      const q = this.queue.get(caseId);
      if (q?.length) {
        const [next, ...rest] = q;
        this.queue.set(caseId, rest);
        this.background(this.run(caseId, next));
      }
    }
  }

  /**
   * Rebuild memory from scratch: your onboarding answers, then what each case taught Reco.
   * Runs in the background; the app hears about it through the usual state events.
   */
  async regenerateMemory() {
    const any = this.store.cases()[0];
    const model = any ? this.model(any) : this.secrets.models[0] ? createModel(this.secrets.models[0]) : null;
    this.store.wipeMemory();
    const s = this.store.settings();
    if (s.onboarded) seedMemory(this.store, s);
    this.emit({ type: "state" });
    if (!model) return;
    for (const c of this.store.cases()) {
      const msgs = this.store
        .thread(c.id)
        .filter((r) => r.type === "user" || r.type === "agent")
        .slice(-24)
        .map((r) => (r.type === "user" ? new HumanMessage(r.text) : new AIMessage(r.type === "agent" ? r.text : "")));
      if (msgs.length) await this.learn(c.id, model, msgs);
    }
    this.emit({ type: "state" });
  }

  /** Save lasting facts from this run to memory. Never blocks or fails the case. */
  private async learn(caseId: string, model: NonNullable<ReturnType<Runner["model"]>>, msgs: BaseMessage[]) {
    try {
      const memory = this.store.memory();
      const updates = await reflect(model, msgs, memory);
      const written: string[] = [];
      for (const u of updates) {
        const merged = mergeFacts(memory.find((f) => f.path === u.path)?.content, u.path, u.facts);
        if (merged) {
          this.store.writeMemory(u.path, merged, "agent");
          written.push(u.path);
        }
      }
      if (written.length) {
        const index = this.store.memory().find((f) => f.path === "MEMORY.md")?.content ?? "# Memory\n";
        const next = indexWith(index, written);
        if (next) this.store.writeMemory("MEMORY.md", next, "agent");
        this.store.audit(caseId, "memory_learned", { paths: written });
        this.emit({ type: "state" });
      }
    } catch {
      /* learning is best-effort */
    }
  }

  isRunning(caseId: string) {
    return this.running.has(caseId);
  }

  async connect(toolkit: string) {
    const composio = await this.composioClient();
    if (!composio) throw new Error(this.store.settings().keysMode === "own" ? "Add your Composio key first" : "Sign in to Reco to connect apps");
    try {
      // Composio retired the old way of starting a sign-in (toolkits.authorize → POST
      // /connected_accounts); a link from the toolkit's auth config is the supported one.
      const configs = await composio.authConfigs.list({ toolkit });
      const ac = configs.items.find((a) => a.status === "ENABLED") ?? configs.items[0];
      if (!ac) throw new Error(`${toolkit} isn't set up for connecting yet`);
      const req = await composio.connectedAccounts.link(this.userId, ac.id);
      this.composio = null; // reload tools after connecting
      return { id: req.id, redirectUrl: req.redirectUrl ?? null };
    } catch (e) {
      // The SDK wraps Composio's answer ("Failed to create connected account link"); the real reason is in cause.
      const err = e as Error & { cause?: Error & { status?: number; error?: unknown } };
      const raw = [err.cause?.message, err.cause?.error ? JSON.stringify(err.cause.error) : "", err.message].filter(Boolean).join(" ");
      const why = raw.match(/"message":"([^"]+)"/)?.[1] ?? err.cause?.message ?? err.message;
      console.error("[connect]", toolkit, raw.slice(0, 600));
      throw new Error(this.viaCloud ? `Couldn't start connecting ${toolkit} through Reco Cloud: ${why}` : `Composio couldn't start connecting ${toolkit}: ${why}`);
    }
  }

  async connections() {
    const composio = await this.composioClient();
    if (!composio) return [];
    const res = await composio.connectedAccounts.list({ userIds: [this.userId] });
    return (res.items ?? []).map((a) => ({ id: a.id, toolkit: a.toolkit?.slug ?? "", status: a.status }));
  }

  async disconnect(id: string) {
    const composio = await this.composioClient();
    if (!composio) return;
    await composio.connectedAccounts.delete(id);
    this.composio = null;
  }

  shot(caseId: string) {
    return join(this.store.p("shots"), `${caseId}.png`);
  }

  /** Take a fresh picture of the case's browser tab. */
  async refreshShot(caseId: string) {
    const cloud = this.cloudBrowser(caseId);
    if (cloud) await cloud.shot(this.shot(caseId));
    else await refreshShot(caseId, this.store.p("shots"));
    this.emit({ type: "case", caseId });
  }

  /** The person types in the panel's picture of the cloud browser (what they type isn't logged). */
  async browserKeys(caseId: string, e: { text?: string; key?: string }) {
    const cloud = this.cloudBrowser(caseId);
    if (!cloud) throw new Error("The cloud browser has closed.");
    await cloud.keys(e);
  }

  /** The person clicks or scrolls in the panel's picture of the cloud browser. */
  async browserPointer(caseId: string, e: { x: number; y: number; dy?: number }) {
    const cloud = this.cloudBrowser(caseId);
    if (!cloud) throw new Error("The cloud browser has closed.");
    await cloud.pointer(e);
    this.store.audit(caseId, "user_browser_input", { kind: e.dy ? "scroll" : "click" });
  }

  /** The live picture of the case's cloud browser (null when it has none open). */
  async liveFrame(caseId: string): Promise<string | null> {
    const cloud = this.cloudBrowser(caseId);
    if (!cloud) return null;
    mkdirSync(this.store.p("shots"), { recursive: true });
    await cloud.shot(this.shot(caseId));
    return this.shot(caseId);
  }

  /**
   * Type one of the user's details into the focused field of the case's browser tab. Name and email
   * come from the profile; phone, address and PIN from the vault. The model never sees them.
   */
  async fillDetail(caseId: string, field: "name" | "email" | "phone" | "address" | "pin_code") {
    const profile = this.store.settings().profile;
    const value =
      field === "name" ? profile.name : field === "email" ? this.secrets.vault.email || profile.email : this.secrets.vault[field];
    if (!value) throw new Error(`Add your ${field === "pin_code" ? "PIN code" : field} in Settings → Profile first.`);
    const cloud = this.cloudBrowser(caseId);
    if (cloud) {
      if (!(await cloud.typeFocused(value))) throw new Error("Click the field in the live view first, then tap the detail to type into it.");
    } else await typeIntoFocused(caseId, value, this.store.p("shots"));
    this.store.audit(caseId, "user_filled_detail", { field });
    this.emit({ type: "case", caseId });
  }
}

function friendlyError(msg: string) {
  if (/401|invalid.*key|unauthori/i.test(msg)) return "The AI model rejected the key. Check it in Settings → Models.";
  if (/429|rate.?limit|quota/i.test(msg)) return "The AI model is rate-limiting right now. Reco will try again on the next check.";
  if (/ENOTFOUND|ECONNREFUSED|fetch failed|network/i.test(msg)) return "Couldn't reach the internet. Reco will try again on the next check.";
  return `Something went wrong: ${msg.slice(0, 300)}`;
}

type PlanRow = Extract<ThreadRow, { type: "plan" }>;

/** Steel's hard limit for one session when reco-connect doesn't say (older deployments ask for 15 minutes). */
const STEEL_MAX_MS = 15 * 60_000;
/** Release a case's cloud browser after this long without a browser step, once its run is over… */
const STEEL_IDLE_MS = 60_000;
/** …or, while the run is still thinking, after this long. */
const STEEL_IDLE_RUNNING_MS = 5 * 60_000;
/** …or, while it waits on the person (an approval, a question, their turn), after this long. */
const STEEL_WAIT_MS = 10 * 60_000;

/** How often the mail watcher looks for brand replies (no AI involved). */
const MAIL_EVERY_MS = Math.max(Number(process.env.RECO_MAIL_CHECK_MINUTES) || 5, 1) * 60_000;
interface MailMeta {
  messageId: string;
  threadId: string;
  sender: string;
  subject?: string;
  messageTimestamp?: string;
}

/** What a scheduled check asks the agent to do. */
function scheduledCheck(c: CaseRow) {
  return c.goal
    ? `Scheduled check, chasing the goal: ${c.goal}. See if the brand has replied: email, replies to your X posts and Reddit comments, and X DMs. Answer anything new in the same thread or conversation. If the goal is met, tell the user and ask them to confirm it's resolved. If not, take the next step toward it: continue the plan from its first unfinished step, follow up, switch channel or escalate if this route has stalled.`
    : "Scheduled check: see if the brand has replied (email, replies to your posts, DMs), answer in the same thread, then continue the active plan from its first unfinished step.";
}

/** How long an open case waits before Reco chases it again, when nothing else is booked. */
const CHASE_HOURS = Math.max(Number(process.env.RECO_CHASE_HOURS) || 24, Number(process.env.RECO_FREE_CHECK_HOURS) || 6);

/** The first line under a plan's "Goal" heading ("## Goal", "**Goal:**", "Goal: …"), tidied to fit a card. */
export function goalOf(plan: string): string | undefined {
  const m =
    plan.match(/^#{1,4}\s*Goal\s*:?\s*\n+\s*(?:[-*]\s*)?(.+)$/im) ??
    plan.match(/^\s*(?:\*\*)?Goal(?:\*\*)?\s*:\s*(?:\*\*)?\s*(.+)$/im);
  const line = m?.[1]
    ?.replace(/\*\*|__|`/g, "")
    .replace(/\[(\d+)\]/g, "")
    .trim()
    .replace(/[.。]$/, "");
  if (!line) return undefined;
  return line.length > 80 ? `${line.slice(0, 79).replace(/\s+\S*$/, "")}…` : line;
}
const lastApprovedPlan = (thread: ThreadRow[]) => [...thread].reverse().find((r): r is PlanRow => r.type === "plan" && r.status === "approved");

/** Steps of the approved plan not yet done or skipped, or null with no approved plan. */
function planLeft(thread: ThreadRow[]) {
  const plan = lastApprovedPlan(thread);
  if (!plan?.steps?.length) return null;
  return plan.steps.filter((_, i) => !["done", "skipped", "yours"].includes(plan.progress?.[i] ?? "todo")).length;
}

/** The approved plan as the agent sees it at the start of every run. */
function activePlanText(thread: ThreadRow[]) {
  const plan = lastApprovedPlan(thread);
  if (!plan) return undefined;
  const steps = (plan.steps ?? []).map((s, i) => `${i + 1}. [${plan.progress?.[i] ?? "todo"}] ${s}`).join("\n");
  return `Active plan (approved): ${plan.title}${plan.held ? `\nON HOLD at the user's word: ${plan.held}. Their newest message decides what happens next.` : ""}${steps ? `\nSteps:\n${steps}` : ""}${plan.plan ? `\n\n${plan.plan.slice(0, 3000)}` : ""}`;
}
