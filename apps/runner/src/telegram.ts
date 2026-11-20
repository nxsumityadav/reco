/**
 * Reco in Telegram. The person makes their own bot with @BotFather and pastes its token in Reco;
 * then they send the bot the pairing code shown in the app. From then on Reco sends that chat its
 * questions (with buttons), approvals (Approve / Decline), plans and updates, and anything they
 * write back reaches the case. Only the paired chat is listened to; everyone else is ignored.
 *
 * Long polling from the Mac, so nothing has to reach in from the internet. Buttons carry the case
 * and row they act on, so they keep working after a restart.
 */
import type { Store, ThreadRow } from "./store";

export interface TelegramRunner {
  createCase(text: string, fileIds?: string[]): { id: string };
  message(caseId: string, text: string, fileIds?: string[]): unknown;
  answer(caseId: string, rowId: string, answer: string, fileIds?: string[]): unknown;
  decide(caseId: string, rowId: string, approved: boolean, args?: Record<string, unknown>): unknown;
  plan(caseId: string, rowId: string, approved: boolean, edited?: string, note?: string): unknown;
}

interface Update {
  update_id: number;
  message?: { message_id: number; chat: { id: number; first_name?: string; username?: string; type: string }; text?: string; reply_to_message?: { message_id: number } };
  callback_query?: { id: string; data?: string; message?: { message_id: number; chat: { id: number } } };
}

type Button = { text: string; callback_data: string };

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

  constructor(
    private token: string,
    private store: Store,
    private runner: () => TelegramRunner,
    private apiBase = process.env.RECO_TELEGRAM_API ?? "https://api.telegram.org",
  ) {}

  private get cfg() {
    return this.store.settings().telegram ?? {};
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
    this.store.saveSettings({ telegram: { ...this.cfg, code } });
    return code;
  }

  status() {
    const c = this.cfg;
    return {
      bot: this.bot?.username ?? null,
      chat: c.chatId ? (c.chatName ?? "your chat") : null,
      code: c.chatId ? null : this.pairCode(),
      error: this.error || null,
    };
  }

  /** Unlinks the chat; a new code is made for the next one. */
  unpair() {
    this.store.saveSettings({ telegram: { code: undefined, chatId: undefined, chatName: undefined } });
  }

  async start() {
    try {
      this.bot = await this.call("getMe");
      this.error = "";
    } catch (e) {
      this.error = (e as { status?: number }).status === 401 ? "The bot token was revoked. Paste a new one." : "Couldn't reach Telegram.";
      if ((e as { status?: number }).status === 401) return;
    }
    // Everything already in the cases counts as seen: only new things are sent.
    for (const c of this.store.cases()) for (const r of this.store.thread(c.id)) this.seen.add(r.id);
    void this.loop();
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

  private async handle(u: Update) {
    if (u.callback_query) return this.onButton(u.callback_query);
    const m = u.message;
    if (!m?.text) return;
    const text = m.text.trim();
    const paired = this.cfg.chatId;

    // Not linked yet: only the pairing code links a chat, and only a private one.
    if (!paired) {
      const code = this.cfg.code;
      if (code && m.chat.type === "private" && text.replace(/^\/start\s*/, "").replace(/\s/g, "") === code) {
        this.store.saveSettings({ telegram: { chatId: m.chat.id, chatName: m.chat.username ? `@${m.chat.username}` : (m.chat.first_name ?? "you") } });
        await this.send(m.chat.id, "Connected. Reco will send its questions, approvals and updates here.\n\nReply to any message to answer that case. /cases lists your cases, /new starts one.");
      }
      return;
    }
    if (m.chat.id !== paired) return; // someone else found the bot: ignore

    const [cmd, ...rest] = text.split(/\s+/);
    const arg = rest.join(" ").trim();
    if (cmd === "/start" || cmd === "/help") {
      return this.send(paired, "Reply to any message from Reco to answer that case.\n\n/cases: your open cases\n/new <what went wrong>: start a case\n/pause and /resume: all agents");
    }
    if (cmd === "/cases") {
      const open = this.store.cases().filter((c) => c.status !== "resolved");
      if (!open.length) return this.send(paired, "No open cases. Start one with /new and what went wrong.");
      const lines = open.slice(0, 15).map((c, i) => `${i + 1}. ${esc(c.title)}${c.status === "needs_you" ? " · <b>needs you</b>" : ""}`);
      return this.send(paired, lines.join("\n"), { html: true });
    }
    if (cmd === "/new") {
      if (!arg) return this.send(paired, "Write what went wrong after /new, for example: /new Flipkart hasn't refunded my ₹2,499 return");
      const c = this.runner().createCase(arg);
      this.lastCase = c.id;
      return this.send(paired, "Started. Reco will write here when it needs you.");
    }
    if (cmd === "/pause" || cmd === "/resume") {
      this.store.saveSettings({ paused: cmd === "/pause" });
      return this.send(paired, cmd === "/pause" ? "All agents paused." : "Agents resumed.");
    }

    // A reply: to the case of the message replied to, else the last case Reco wrote about.
    const caseId = (m.reply_to_message && this.sentFor.get(m.reply_to_message.message_id)) ?? this.lastCase;
    if (!caseId || !this.store.case(caseId)) return this.send(paired, "Reply to one of Reco's messages so it knows which case this is for, or start a new one with /new.");
    // A question waiting on the user takes the reply as its answer.
    const waiting = this.store.thread(caseId).find((r) => r.type === "question" && r.status === "pending" && r.waiting);
    if (waiting) this.runner().answer(caseId, waiting.id, text);
    else this.runner().message(caseId, text);
    this.lastCase = caseId;
  }

  private async onButton(q: NonNullable<Update["callback_query"]>) {
    const chat = q.message?.chat.id;
    if (!chat || chat !== this.cfg.chatId) return;
    const [kind, caseId, rowId, value] = (q.data ?? "").split(":");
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
    await this.call("answerCallbackQuery", { callback_query_id: q.id, text: clip(done || "Done", 180) }).catch(() => {});
    if (q.message && done) await this.call("editMessageReplyMarkup", { chat_id: chat, message_id: q.message.message_id, reply_markup: { inline_keyboard: [[{ text: done, callback_data: "x" }]] } }).catch(() => {});
  }

  private async send(chatId: number, text: string, opts: { html?: boolean; buttons?: Button[][]; caseId?: string } = {}) {
    const sent = await this.call<{ message_id: number }>("sendMessage", {
      chat_id: chatId,
      text: clip(text, 4000),
      ...(opts.html ? { parse_mode: "HTML" } : {}),
      link_preview_options: { is_disabled: true },
      ...(opts.buttons ? { reply_markup: { inline_keyboard: opts.buttons } } : {}),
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
        return r.tone === "error" ? { text: `${head}${esc(r.text)}` } : null;
      default:
        return null;
    }
  }
}
