/**
 * Reco in Telegram. The person makes their own bot with @BotFather and pastes its token in Reco;
 * then they send the bot the pairing code shown in the app. From then on Reco sends that chat its
 * questions (with buttons), approvals (Approve / Decline), plans and updates, and anything they
 * write back reaches the case. Only the paired chat is listened to; everyone else is ignored.
 *
 * Two ways to receive. Signed out: long polling from the Mac, so nothing has to reach in from the
 * internet. Signed in to Reco Cloud: the bot's webhook is the reco-telegram function, which queues
 * updates; the Mac (while on) or a cloud session (while it's off) hands them to `handleUpdate`.
 * Buttons carry the case and row they act on, so they keep working after a restart or on the
 * other side.
 */
import type { Settings, Store, ThreadRow } from "./store";

export type TelegramState = NonNullable<Settings["telegram"]>;

/** Where the chat link lives: the Mac's settings, or the person's cloud_telegram row. */
export interface TelegramStateStore {
  get(): TelegramState;
  set(next: TelegramState): void;
}

export interface TelegramOptions {
  /** Default: the Store's settings. */
  state?: TelegramStateStore;
  /** "poll" (getUpdates) or "push" (updates handed in with handleUpdate). Default "poll". */
  receive?: "poll" | "push";
  /** Pausing all agents is a setting on the Mac; a cloud session can't change it. Default true. */
  canPause?: boolean;
}

export interface TelegramRunner {
  createCase(text: string, fileIds?: string[]): { id: string };
  addUpload(caseId: string, name: string, bytes: Buffer): Promise<{ id: string; name: string }>;
  message(caseId: string, text: string, fileIds?: string[]): unknown;
  answer(caseId: string, rowId: string, answer: string, fileIds?: string[]): unknown;
  decide(caseId: string, rowId: string, approved: boolean, args?: Record<string, unknown>): unknown;
  plan(caseId: string, rowId: string, approved: boolean, edited?: string, note?: string): unknown;
  connect(toolkit: string): Promise<{ redirectUrl: string | null }>;
  connections(): Promise<{ toolkit: string; status: string }[]>;
}

export interface Update {
  update_id: number;
  message?: {
    message_id: number;
    chat: { id: number; first_name?: string; username?: string; type: string };
    text?: string;
    caption?: string;
    document?: { file_id: string; file_name?: string; file_size?: number; mime_type?: string };
    photo?: { file_id: string; file_size?: number; width: number; height: number }[];
    reply_to_message?: { message_id: number };
  };
  callback_query?: { id: string; data?: string; message?: { message_id: number; chat: { id: number } } };
}

type Button = { text: string; callback_data: string } | { text: string; url: string };

/** The home buttons, after pairing and on /start. */
const HOME: Button[][] = [
  [{ text: "📂 My cases", callback_data: "ca" }, { text: "➕ New case", callback_data: "n" }],
  [{ text: "✅ Waiting for me", callback_data: "ap" }, { text: "🔌 Apps", callback_data: "apps" }],
];

/** The keyboard that stays under the chat, so nothing needs typing. Each label maps to a command. */
const KEYS: Record<string, string> = {
  "📂 Cases": "/cases",
  "➕ New case": "/new",
  "✅ Waiting": "/approvals",
  "🔌 Apps": "/apps",
  "📊 Status": "/status",
  "⏸ Pause": "/pause",
  "▶ Resume": "/resume",
};
const keyboard = (paused: boolean) => ({
  keyboard: [
    [{ text: "📂 Cases" }, { text: "➕ New case" }],
    [{ text: "✅ Waiting" }, { text: "🔌 Apps" }],
    [{ text: "📊 Status" }, { text: paused ? "▶ Resume" : "⏸ Pause" }],
  ],
  resize_keyboard: true,
  is_persistent: true,
  input_field_placeholder: "Message the case you're in…",
});

/** Apps that can be connected from Telegram (Composio toolkits). */
const APPS = [
  { toolkit: "gmail", name: "Gmail" },
  { toolkit: "outlook", name: "Outlook" },
  { toolkit: "linkedin", name: "LinkedIn" },
  { toolkit: "reddit", name: "Reddit" },
];

/** The slash menu Telegram shows when the person types "/". */
const COMMANDS = [
  { command: "cases", description: "📂 Your cases: tap one to talk about it" },
  { command: "new", description: "➕ Start a new case" },
  { command: "approvals", description: "✅ What's waiting for you" },
  { command: "status", description: "📊 Where everything stands" },
  { command: "apps", description: "🔌 Connect Gmail and other apps" },
  { command: "pause", description: "⏸ Pause all agents" },
  { command: "resume", description: "▶ Resume all agents" },
  { command: "help", description: "❓ How this works" },
];

const isWaiting = (r: ThreadRow) =>
  (r.type === "approval" || r.type === "plan" || r.type === "question" || r.type === "handoff" || r.type === "connect") && r.status === "pending";

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const clip = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1).trimEnd()}…` : s);
const plain = (md: string) =>
  md
    .split(/\n\s*\**sources?\**:?\s*\n/i)[0]
    .replace(/\[(\d+)\]/g, "")
    .replace(/\*\*(.+?)\*\*/g, "$1")
    .replace(/^#{1,6}\s+/gm, "")
    .trim();

/** The words a send would put out, from its usual argument names. */
const draftOf = (args: Record<string, unknown>) =>
  ["subject", "body", "message_body", "text", "commentary", "title"]
    .map((k) => (typeof args[k] === "string" ? String(args[k]) : ""))
    .filter(Boolean)
    .join("\n\n");

export class TelegramBridge {
  private offset = 0;
  private stopped = false;
  private abort: AbortController | null = null;
  private bot: { username?: string; first_name?: string } | null = null;
  private error = "";
  // Rows already sent (or there before Telegram was connected), so nothing is sent twice.
  private seen = new Set<string>();
  // Which case each message we sent belongs to, so a reply goes to the right case.
  private sentFor = new Map<number, string>();
  private lastCase: string | null = null;
  // Waiting for the "what went wrong" message after /new; text sent with no case picked yet.
  private awaitingNew = false;
  private pendingText = "";

  constructor(
    private token: string,
    private store: Store,
    private runner: () => TelegramRunner,
    private apiBase = process.env.RECO_TELEGRAM_API ?? "https://api.telegram.org",
    private opts: TelegramOptions = {},
  ) {}

  private get cfg(): TelegramState {
    return this.opts.state ? this.opts.state.get() : (this.store.settings().telegram ?? {});
  }
  private setCfg(next: TelegramState) {
    if (this.opts.state) this.opts.state.set(next);
    else this.store.saveSettings({ telegram: next });
  }

  /** Rows the other side produced (and already sent): never send them from here. */
  markSeen(rowIds: Iterable<string>) {
    for (const id of rowIds) this.seen.add(id);
  }

  /** Count everything already in the cases as sent: only rows made from now on go out. */
  prime() {
    for (const c of this.store.cases()) for (const r of this.store.thread(c.id)) this.seen.add(r.id);
  }

  /** One update from the queue (push mode). Never throws. */
  async handleUpdate(u: Update) {
    await this.handle(u).catch((e) => console.error("[telegram]", (e as Error).message));
  }

  private async call<T = unknown>(method: string, body: Record<string, unknown> = {}, signal?: AbortSignal): Promise<T> {
    const res = await fetch(`${this.apiBase}/bot${this.token}/${method}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
      signal,
    });
    const data = (await res.json().catch(() => ({}))) as { ok?: boolean; result?: T; description?: string };
    if (!data.ok) throw Object.assign(new Error(data.description ?? `Telegram ${res.status}`), { status: res.status });
    return data.result as T;
  }

  /** The code to send the bot to link this chat. */
  pairCode(): string {
    const existing = this.cfg.code;
    if (existing) return existing;
    const code = String(Math.floor(100000 + Math.random() * 900000));
    this.setCfg({ ...this.cfg, code });
    return code;
  }

  status() {
    const c = this.cfg;
    return {
      bot: this.bot?.username ?? null,
      botName: this.bot?.first_name ?? null,
      chat: c.chatId ? (c.chatName ?? "your chat") : null,
      code: c.chatId ? null : this.pairCode(),
      level: c.level ?? "all",
      error: this.error || null,
    };
  }

  /** "all": everything Reco does; "needs_me": only questions, approvals, plans and brand replies. */
  setLevel(level: "all" | "needs_me") {
    this.setCfg({ ...this.cfg, level });
  }

  /** A message to prove the link works, from the app's "Send a test" button. */
  async sendTest() {
    const chat = this.cfg.chatId;
    if (!chat) throw new Error("Link your chat first");
    await this.send(chat, "✅ Reco is connected. Updates for your cases will arrive here.", { keyboard: true });
  }

  /** Unlinks the chat; a new code is made for the next one. */
  unpair() {
    this.setCfg({ code: undefined, chatId: undefined, chatName: undefined });
  }

  async start() {
    try {
      this.bot = await this.call("getMe");
      this.error = "";
    } catch (e) {
      this.error = (e as { status?: number }).status === 401 ? "The bot token was revoked. Paste a new one." : "Couldn't reach Telegram.";
      if ((e as { status?: number }).status === 401) return;
    }
    // The "/" menu in Telegram.
    await this.call("setMyCommands", { commands: COMMANDS }).catch(() => {});
    // What people see before they start the chat, and in the bot's profile.
    await this.call("setMyShortDescription", { short_description: "Reco gets brands to refund, replace and repair. Your updates and approvals, here." }).catch(() => {});
    await this.call("setMyDescription", {
      description: "This bot is linked to your Reco app. Reco sends its questions, approvals and updates here, and you can answer, approve, start cases and send invoices or photos from your phone.\n\nOpen Reco on your Mac → Connectors → Telegram to link this chat.",
    }).catch(() => {});
    // Everything already in the cases counts as seen: only new things are sent.
    this.prime();
    if ((this.opts.receive ?? "poll") === "poll") void this.loop();
  }

  stop() {
    this.stopped = true;
    this.abort?.abort();
  }

  private async loop() {
    let wait = 1000;
    while (!this.stopped) {
      this.abort = new AbortController();
      try {
        const updates = await this.call<Update[]>("getUpdates", { offset: this.offset, timeout: 30, allowed_updates: ["message", "callback_query"] }, this.abort.signal);
        wait = 1000;
        for (const u of updates) {
          this.offset = u.update_id + 1;
          await this.handle(u).catch((e) => console.error("[telegram]", (e as Error).message));
        }
      } catch (e) {
        if (this.stopped) return;
        if ((e as { status?: number }).status === 401) {
          this.error = "The bot token was revoked. Paste a new one.";
          return;
        }
        await new Promise((r) => setTimeout(r, wait));
        wait = Math.min(wait * 2, 60_000);
      }
    }
  }

  private async handle(u: Update): Promise<unknown> {
    if (u.callback_query) return this.onButton(u.callback_query);
    const m = u.message;
    if (!m) return;
    const paired = this.cfg.chatId;
    // A PDF, photo or other file from the linked chat: it joins the case like an upload in the app.
    if ((m.document || m.photo?.length) && paired && m.chat.id === paired) return this.onFile(m, paired);
    if (!m.text) return;
    const text = m.text.trim();

    // Not linked yet: only the pairing code links a chat, and only a private one.
    if (!paired) {
      const code = this.cfg.code;
      if (code && m.chat.type === "private" && text.replace(/^\/start\s*/, "").replace(/\s/g, "") === code) {
        this.setCfg({ chatId: m.chat.id, chatName: m.chat.username ? `@${m.chat.username}` : (m.chat.first_name ?? "you") });
        await this.send(m.chat.id, "✅ Connected. Reco will send its questions, approvals and updates here.", { keyboard: true });
        await this.send(m.chat.id, "Use the buttons below to see your cases, start one, or check what's waiting. You can also send invoices and photos.", { buttons: HOME });
      }
      return;
    }
    if (m.chat.id !== paired) return; // someone else found the bot: ignore

    // A tap on the keyboard under the chat is the same as its command.
    if (KEYS[text]) return this.handle({ ...u, message: { ...m, text: KEYS[text] } });
    const [raw, ...rest] = text.split(/\s+/);
    const cmd = raw.toLowerCase().replace(/@\w+$/, ""); // "/cases@reco_bot" in groups
    const arg = rest.join(" ").trim();
    if (cmd.startsWith("/")) this.awaitingNew = false;
    // t.me/<bot>?start=apps (the app's "Connect from Telegram") opens straight on the app list.
    if (cmd === "/start" && arg === "apps") return this.listApps(paired);
    if (cmd === "/start" || cmd === "/help" || cmd === "/menu") return this.home(paired);
    if (cmd === "/cases") return this.listCases(paired);
    if (cmd === "/approvals") return this.listWaiting(paired);
    if (cmd === "/status") return this.overview(paired);
    if (cmd === "/apps") return this.listApps(paired);
    if (cmd === "/new") {
      if (arg) return this.startCase(paired, arg);
      this.awaitingNew = true;
      return this.send(paired, "What went wrong? Send it in one message: the brand, the order and what you want.\n\nFor example: Flipkart hasn't refunded my ₹2,499 return from 3 May.", { buttons: [[{ text: "Cancel", callback_data: "x" }]] });
    }
    if (cmd === "/pause" || cmd === "/resume") {
      if (this.opts.canPause === false) return this.send(paired, "Your Mac is off right now. Pause or resume agents in the Reco app when it's back on.");
      this.store.saveSettings({ paused: cmd === "/pause" });
      return this.send(paired, cmd === "/pause" ? "⏸ All agents paused. Nothing is sent until you resume." : "▶ Agents resumed.", { keyboard: true });
    }

    // The message after /new starts the case.
    if (this.awaitingNew) {
      this.awaitingNew = false;
      return this.startCase(paired, text);
    }

    // Anything else goes to: the case of the message replied to, else the case picked in /cases,
    // else the case Reco last wrote about.
    const caseId = (m.reply_to_message && this.sentFor.get(m.reply_to_message.message_id)) ?? this.active() ?? this.lastCase;
    if (!caseId || !this.store.case(caseId)) {
      this.pendingText = text;
      return this.send(paired, "Which case is this for?", { buttons: [...this.caseButtons(), [{ text: "＋ Start a new case with this", callback_data: "nt" }]] });
    }
    this.toCase(caseId, text);
  }

  /** Downloads a file sent in the chat and adds it to the right case (or starts one with it). */
  private async onFile(m: NonNullable<Update["message"]>, chat: number) {
    const doc = m.document;
    const photo = m.photo?.length ? m.photo.reduce((a, b) => (b.width * b.height > a.width * a.height ? b : a)) : null;
    const fileId = doc?.file_id ?? photo?.file_id;
    const size = doc?.file_size ?? photo?.file_size ?? 0;
    if (!fileId) return;
    // Telegram lets bots download files up to 20 MB.
    if (size > 20 * 1024 * 1024) return this.send(chat, "That file is over 20 MB, which Telegram won't hand to bots. Add it in the Reco app instead.");
    const name = doc?.file_name ?? `photo-${new Date().toISOString().slice(0, 19).replace(/[:T]/g, "-")}.jpg`;
    const caption = m.caption?.trim() ?? "";

    let bytes: Buffer;
    try {
      const f = await this.call<{ file_path?: string }>("getFile", { file_id: fileId });
      if (!f.file_path) throw new Error("no path");
      const res = await fetch(`${this.apiBase}/file/bot${this.token}/${f.file_path}`);
      if (!res.ok) throw new Error(String(res.status));
      bytes = Buffer.from(await res.arrayBuffer());
    } catch {
      return this.send(chat, "Couldn't download that file from Telegram. Try sending it again.");
    }

    // Which case: the one replied to, else the one picked, else the last one Reco wrote about.
    const target = this.awaitingNew ? null : ((m.reply_to_message && this.sentFor.get(m.reply_to_message.message_id)) ?? this.active() ?? this.lastCase);
    try {
      if (!target || !this.store.case(target)) {
        this.awaitingNew = false;
        const up = await this.runner().addUpload("inbox", name, bytes);
        const c = this.runner().createCase(caption || `I've sent ${name} about a problem with a purchase.`, [up.id]);
        this.setActive(c.id);
        return this.send(chat, `Got ${name}. Started a new case with it; Reco is reading it now.`, { buttons: [[{ text: "My cases", callback_data: "ca" }]] });
      }
      const up = await this.runner().addUpload(target, name, bytes);
      const waiting = this.store.thread(target).find((r) => r.type === "question" && r.status === "pending" && r.waiting);
      if (waiting) this.runner().answer(target, waiting.id, caption || `Here's ${name}.`, [up.id]);
      else this.runner().message(target, caption || `I've added ${name}.`, [up.id]);
      this.lastCase = target;
      return this.send(chat, `Got ${name}. Added to ${clip(this.store.case(target)!.title, 50)}.`);
    } catch (e) {
      return this.send(chat, (e as Error).message);
    }
  }

  /** Sends what the person wrote to a case: as the answer if Reco is waiting on a question. */
  private toCase(caseId: string, text: string) {
    const waiting = this.store.thread(caseId).find((r) => r.type === "question" && r.status === "pending" && r.waiting);
    if (waiting) this.runner().answer(caseId, waiting.id, text);
    else this.runner().message(caseId, text);
    this.lastCase = caseId;
  }

  private active(): string | null {
    const id = this.cfg.activeCase;
    return id && this.store.case(id) ? id : null;
  }

  private setActive(caseId: string) {
    this.setCfg({ ...this.cfg, activeCase: caseId });
    this.lastCase = caseId;
  }

  private async startCase(chat: number, text: string) {
    const c = this.runner().createCase(text);
    this.setActive(c.id);
    return this.send(chat, "Started. Reco is on it and will write here when it needs you. Anything you send now goes to this case.", { buttons: [[{ text: "My cases", callback_data: "ca" }]] });
  }

  private counts() {
    const open = this.store.cases().filter((c) => c.status !== "resolved");
    const waiting = open.reduce((n, c) => n + this.store.thread(c.id).filter(isWaiting).length, 0);
    return { open: open.length, needsYou: open.filter((c) => c.status === "needs_you").length, waiting };
  }

  private async home(chat: number) {
    const current = this.active();
    const n = this.counts();
    // The keyboard under the chat comes with this message; the buttons come with the next.
    await this.send(
      chat,
      [
        "<b>Reco</b>",
        `${n.open} open case${n.open === 1 ? "" : "s"}${n.waiting ? ` · <b>${n.waiting} waiting for you</b>` : ""}`,
        current ? `Talking about: <b>${esc(clip(this.store.case(current)!.title, 60))}</b>` : "",
        "",
        "Use the buttons below, send a message to the case you're in, or send an invoice or photo.",
      ]
        .filter((l, i) => l || i === 3)
        .join("\n"),
      { html: true, keyboard: true },
    );
    return this.send(chat, "What would you like to do?", { buttons: HOME });
  }

  /** Every open case at a glance. */
  private overview(chat: number) {
    const open = this.store.cases().filter((c) => c.status !== "resolved");
    if (!open.length) return this.send(chat, "No open cases.", { buttons: [[{ text: "➕ New case", callback_data: "n" }]] });
    const label = (s: string) => (s === "needs_you" ? "🟣 Needs you" : s === "waiting" ? "⏳ Waiting on the brand" : "⚙️ Working");
    const lines = open.slice(0, 12).map((c) => {
      const next = c.nextCheckAt ? ` · next check ${new Date(c.nextCheckAt).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })}` : "";
      return `<b>${esc(clip(c.title, 50))}</b>\n${label(c.status)}${c.goal ? ` · ${esc(clip(c.goal, 50))}` : ""}${next}`;
    });
    return this.send(chat, lines.join("\n\n"), { html: true, buttons: this.caseButtons() });
  }

  private caseButtons(): Button[][] {
    return this.store
      .cases()
      .filter((c) => c.status !== "resolved")
      .slice(0, 12)
      .map((c) => [{ text: `${c.status === "needs_you" ? "● " : ""}${clip(c.title, 40)}`, callback_data: `c:${c.id}` }]);
  }

  private listCases(chat: number) {
    const rows = this.caseButtons();
    if (!rows.length) return this.send(chat, "No open cases yet.", { buttons: [[{ text: "＋ New case", callback_data: "n" }]] });
    return this.send(chat, "Pick a case to talk about. ● means it needs you.", { buttons: [...rows, [{ text: "＋ New case", callback_data: "n" }]] });
  }

  /** One case: where it stands, what's waiting, and what Reco said last. */
  private async showCase(chat: number, caseId: string) {
    const c = this.store.case(caseId);
    if (!c) return this.send(chat, "That case is gone.");
    this.setActive(caseId);
    const thread = this.store.thread(caseId);
    const last = [...thread].reverse().find((r) => r.type === "agent") as { text: string } | undefined;
    const waiting = thread.filter((r) => isWaiting(r));
    const status = c.status === "needs_you" ? "Needs you" : c.status === "resolved" ? "Resolved" : c.status === "waiting" ? "Waiting on the brand" : "Working";
    const lines = [
      `<b>${esc(c.title)}</b>`,
      `${status}${c.goal ? ` · Goal: ${esc(c.goal)}` : ""}`,
      last ? `\n<i>Reco:</i> ${esc(clip(plain(last.text), 600))}` : "",
      `\nAnything you send now goes to this case.`,
    ].filter(Boolean);
    const buttons: Button[][] = [];
    if (waiting.length) buttons.push([{ text: `Waiting for you (${waiting.length})`, callback_data: `w:${caseId}` }]);
    buttons.push([{ text: "Switch case", callback_data: "ca" }, { text: "＋ New case", callback_data: "n" }]);
    return this.send(chat, lines.join("\n"), { html: true, buttons, caseId });
  }

  /** Everything waiting on the person (approvals, questions, plans), each with its buttons. */
  private async listWaiting(chat: number, onlyCase?: string) {
    const cases = this.store.cases().filter((c) => c.status !== "resolved" && (!onlyCase || c.id === onlyCase));
    let n = 0;
    for (const c of cases) {
      for (const r of this.store.thread(c.id)) {
        if (!isWaiting(r)) continue;
        const out = this.render(c.title, c.id, r);
        if (!out) continue;
        n++;
        await this.send(chat, out.text, { html: true, buttons: out.buttons, caseId: c.id });
        if (n >= 10) return this.send(chat, "There's more waiting: open Reco to see it all.");
      }
    }
    if (!n) return this.send(chat, "Nothing is waiting for you. 🎉", { buttons: [[{ text: "My cases", callback_data: "ca" }]] });
  }

  /** Apps Reco can use, with Connect buttons that open the sign-in on this phone. */
  private async listApps(chat: number, note = "") {
    let conns: { toolkit: string; status: string }[] = [];
    try {
      conns = await this.runner().connections();
    } catch {
      /* not set up: every app shows Connect */
    }
    const on = (t: string) => conns.some((c) => c.toolkit.toLowerCase() === t && c.status === "ACTIVE");
    const rows: Button[][] = APPS.map((a) => [on(a.toolkit) ? { text: `✓ ${a.name} connected`, callback_data: "x" } : { text: `Connect ${a.name}`, callback_data: `k:${a.toolkit}` }]);
    return this.send(chat, `${note ? `${note}\n\n` : ""}Apps let Reco read order emails and write to brands for you. X is coming soon.`, { buttons: rows });
  }

  private async onButton(q: NonNullable<Update["callback_query"]>) {
    const chat = q.message?.chat.id;
    if (!chat || chat !== this.cfg.chatId) return;
    const ack = (text = "") => this.call("answerCallbackQuery", { callback_query_id: q.id, ...(text ? { text: clip(text, 180) } : {}) }).catch(() => {});
    const [kind, caseId, rowId, value] = (q.data ?? "").split(":");

    // Menu buttons: no row to act on.
    if (kind === "x") return ack();
    if (kind === "ca") return ack().then(() => this.listCases(chat));
    if (kind === "ap") return ack().then(() => this.listWaiting(chat));
    if (kind === "apps") return ack().then(() => this.listApps(chat));
    if (kind === "c") return ack().then(() => this.showCase(chat, caseId));
    if (kind === "w") return ack().then(() => this.listWaiting(chat, caseId));
    if (kind === "n") {
      this.awaitingNew = true;
      await ack();
      return this.send(chat, "What went wrong? Send it in one message: the brand, the order and what you want.");
    }
    if (kind === "nt") {
      await ack();
      const text = this.pendingText;
      this.pendingText = "";
      return text ? this.startCase(chat, text) : this.send(chat, "Send what went wrong and I'll start the case.");
    }
    if (kind === "k") {
      await ack("Opening sign-in…");
      try {
        const r = await this.runner().connect(caseId);
        const name = APPS.find((a) => a.toolkit === caseId)?.name ?? caseId;
        if (!r.redirectUrl) return this.listApps(chat, `${name} is connected.`);
        return this.send(chat, `Tap to sign in to ${name}. When you're done, come back and tap “I've signed in”.`, {
          buttons: [[{ text: `Sign in to ${name}`, url: r.redirectUrl }], [{ text: "I've signed in", callback_data: "apps" }]],
        });
      } catch (e) {
        return this.send(chat, (e as Error).message);
      }
    }

    const row = caseId && rowId ? this.store.thread(caseId).find((r) => r.id === rowId) : undefined;
    let done = "";
    try {
      if (!row) throw new Error("That's gone from Reco");
      if (kind === "a" && row.type === "approval") {
        this.runner().decide(caseId, rowId, value === "1");
        done = value === "1" ? "Approved ✓" : "Declined";
      } else if (kind === "p" && row.type === "plan") {
        this.runner().plan(caseId, rowId, value === "1");
        done = value === "1" ? "Plan approved ✓" : "Reco will revise the plan";
      } else if (kind === "q" && row.type === "question") {
        const answer = row.options[Number(value)];
        if (!answer) throw new Error("That option is gone");
        this.runner().answer(caseId, rowId, answer);
        done = `Answered: ${answer}`;
      }
    } catch (e) {
      done = /already|nothing to/i.test((e as Error).message) ? "Already decided in Reco" : (e as Error).message;
    }
    this.lastCase = caseId || this.lastCase;
    await ack(done || "Done");
    if (q.message && done) await this.call("editMessageReplyMarkup", { chat_id: chat, message_id: q.message.message_id, reply_markup: { inline_keyboard: [[{ text: done, callback_data: "x" }]] } }).catch(() => {});
  }

  private async send(chatId: number, text: string, opts: { html?: boolean; buttons?: Button[][]; caseId?: string; keyboard?: boolean } = {}) {
    const markup = opts.buttons ? { inline_keyboard: opts.buttons } : opts.keyboard ? keyboard(this.store.settings().paused) : undefined;
    const sent = await this.call<{ message_id: number }>("sendMessage", {
      chat_id: chatId,
      text: clip(text, 4000),
      ...(opts.html ? { parse_mode: "HTML" } : {}),
      link_preview_options: { is_disabled: true },
      ...(markup ? { reply_markup: markup } : {}),
    });
    if (opts.caseId) {
      this.sentFor.set(sent.message_id, opts.caseId);
      this.lastCase = opts.caseId;
      if (this.sentFor.size > 500) this.sentFor.delete(this.sentFor.keys().next().value!);
    }
    return sent;
  }

  /** Sends whatever is new in a case: Reco's messages, questions, approvals, plans, handoffs. */
  async notify(caseId: string) {
    const chat = this.cfg.chatId;
    const c = this.store.case(caseId);
    if (!chat || !c) return;
    for (const r of this.store.thread(caseId)) {
      if (this.seen.has(r.id)) continue;
      this.seen.add(r.id);
      // "Only what needs me": skip Reco's running updates.
      if (this.cfg.level === "needs_me" && (r.type === "agent" || (r.type === "notice" && r.tone !== "error" && !/^New email from /.test(r.text)))) continue;
      const out = this.render(c.title, caseId, r);
      if (out) await this.send(chat, out.text, { html: true, buttons: out.buttons, caseId }).catch((e) => console.error("[telegram]", (e as Error).message));
    }
  }

  private render(title: string, caseId: string, r: ThreadRow): { text: string; buttons?: Button[][] } | null {
    const head = `<b>${esc(clip(title, 80))}</b>\n`;
    switch (r.type) {
      case "agent": {
        const body = plain(r.text);
        return body ? { text: head + esc(clip(body, 3000)) } : null;
      }
      case "question":
        if (r.status !== "pending") return null;
        return {
          text: `${head}${esc(r.question)}${r.why ? `\n<i>${esc(r.why)}</i>` : ""}${r.options.length ? "" : "\n\nReply with your answer."}`,
          buttons: r.options.length ? r.options.slice(0, 8).map((o, i) => [{ text: clip(o, 60), callback_data: `q:${caseId}:${r.id}:${i}` }]) : undefined,
        };
      case "approval": {
        if (r.status !== "pending") return null;
        const draft = draftOf(r.args);
        return {
          text: `${head}<b>Needs your OK:</b> ${esc(r.title)}\n${esc(r.reason)}${draft ? `\n\n<blockquote>${esc(clip(draft, 2500))}</blockquote>` : ""}`,
          buttons: [[{ text: "Approve", callback_data: `a:${caseId}:${r.id}:1` }, { text: "Decline", callback_data: `a:${caseId}:${r.id}:0` }]],
        };
      }
      case "plan":
        if (r.status !== "pending") return null;
        return {
          text: `${head}<b>Plan: ${esc(r.title)}</b>\n\n${esc(clip(plain(r.plan ?? ""), 2500))}`,
          buttons: [[{ text: "Approve plan", callback_data: `p:${caseId}:${r.id}:1` }, { text: "Ask for changes", callback_data: `p:${caseId}:${r.id}:0` }]],
        };
      case "handoff":
        return r.status === "pending" ? { text: `${head}Your turn in the browser: ${esc(r.reason)}\nOpen Reco on your Mac to take over.` } : null;
      case "connect":
        return r.status === "pending" ? { text: `${head}Reco needs ${esc(r.toolkit)} connected: ${esc(r.reason)}\nOpen Reco to connect it.` } : null;
      case "notice":
        // Errors, and news such as "New email from Flipkart: …".
        return r.tone === "error" || /^New email from /.test(r.text) ? { text: `${head}${esc(r.text)}` } : null;
      default:
        return null;
    }
  }
}
