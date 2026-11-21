import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { createServer, type Server } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, test } from "node:test";
import { Store } from "./store";
import { TelegramBridge, type TelegramRunner } from "./telegram";

// A stand-in for api.telegram.org: queues updates for getUpdates, records what the bot sends.
const sent: { method: string; body: Record<string, unknown>; id: number }[] = [];
let queue: unknown[] = [];
let nextUpdate = 1;
let server: Server;
let base = "";
const push = (u: Record<string, unknown>) => queue.push({ update_id: nextUpdate++, ...u });
const settle = () => new Promise((r) => setTimeout(r, 250));

const dir = mkdtempSync(join(tmpdir(), "reco-tg-"));
const store = new Store(dir);
const calls: string[] = [];
const runner: TelegramRunner = {
  createCase: (text) => (calls.push(`new:${text}`), { id: "x" }),
  message: (id, text) => calls.push(`message:${id}:${text}`),
  answer: (id, row, a) => {
    calls.push(`answer:${id}:${row}:${a}`);
    store.updateRow(id, row, { status: "answered", answer: a, waiting: false } as never);
  },
  decide: (id, row, ok) => calls.push(`decide:${id}:${row}:${ok}`),
  plan: (id, row, ok) => calls.push(`plan:${id}:${row}:${ok}`),
  addUpload: async (id, name, bytes) => (calls.push(`upload:${id}:${name}:${bytes.toString()}`), { id: "file1", name }),
  connect: async (t) => (calls.push(`connect:${t}`), { redirectUrl: `https://connect.example/${t}` }),
  connections: async () => [{ toolkit: "GMAIL", status: "ACTIVE" }],
};
let bridge: TelegramBridge;
const ME = { id: 42, type: "private", first_name: "Sumit", username: "sumit" };

before(async () => {
  let msgId = 100;
  server = createServer((req, res) => {
    let body = "";
    req.on("data", (c) => (body += c));
    req.on("end", () => {
      // File downloads: /file/bot<token>/<path>
      if (req.url!.startsWith("/file/")) return res.end("%PDF-1.4 invoice");
      const method = req.url!.split("/").pop()!;
      const b = JSON.parse(body || "{}");
      res.setHeader("content-type", "application/json");
      if (method === "getFile") return res.end(JSON.stringify({ ok: true, result: { file_path: "documents/invoice.pdf" } }));
      if (method === "getMe") return res.end(JSON.stringify({ ok: true, result: { username: "reco_test_bot" } }));
      if (method === "getUpdates") {
        const out = queue;
        queue = [];
        // Long poll: hold briefly when there's nothing to give.
        return setTimeout(() => res.end(JSON.stringify({ ok: true, result: out })), out.length ? 0 : 60);
      }
      const id = msgId++;
      sent.push({ method, body: b, id });
      res.end(JSON.stringify({ ok: true, result: { message_id: id } }));
    });
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", () => r()));
  base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
  bridge = new TelegramBridge("123:abc", store, () => runner, base);
  await bridge.start();
});

after(() => {
  bridge.stop();
  server.close();
  rmSync(dir, { recursive: true, force: true });
});

test("only the pairing code links a chat", async () => {
  const code = bridge.status().code!;
  assert.match(code, /^\d{6}$/);
  push({ message: { message_id: 1, chat: ME, text: "/start 000000" } });
  await settle();
  assert.equal(store.settings().telegram?.chatId, undefined, "a wrong code links nothing");
  push({ message: { message_id: 2, chat: ME, text: `/start ${code}` } });
  await settle();
  assert.equal(store.settings().telegram?.chatId, 42);
  assert.equal(bridge.status().chat, "@sumit");
  const welcome = sent.filter((x) => x.method === "sendMessage").slice(-2);
  assert.match(String(welcome[0].body.text), /Connected/);
  const kb = (welcome[0].body.reply_markup as { keyboard?: { text: string }[][] }).keyboard!.flat().map((k) => k.text);
  assert.deepEqual(kb.slice(0, 4), ["📂 Cases", "➕ New case", "✅ Waiting", "🔌 Apps"], "the keyboard under the chat");
});

test("questions arrive with buttons, and a tap answers them", async () => {
  const c = { id: "case00000001", title: "Samsung TV warranty claim", brand: "Samsung", kind: "Warranty" as const, status: "needs_you" as const, stage: 0, allowedRecipients: [], allowedDomains: [], createdAt: "", updatedAt: "" };
  store.saveCase(c);
  const q = store.push(c.id, { type: "question", question: "What outcome do you want?", why: "To plan.", options: ["Refund", "Replacement"], status: "pending", waiting: true });
  await bridge.notify(c.id);
  const msg = sent.at(-1)!;
  assert.equal(msg.method, "sendMessage");
  assert.match(String(msg.body.text), /Samsung TV warranty claim[\s\S]*What outcome do you want\?/);
  const buttons = (msg.body.reply_markup as { inline_keyboard: { text: string; callback_data: string }[][] }).inline_keyboard.flat();
  assert.deepEqual(buttons.map((b) => b.text), ["Refund", "Replacement"]);
  assert.ok(buttons.every((b) => Buffer.byteLength(b.callback_data) <= 64), "Telegram's 64-byte limit");

  push({ callback_query: { id: "cb1", data: buttons[1].callback_data, message: { message_id: 101, chat: { id: 42 } } } });
  await settle();
  assert.ok(calls.includes(`answer:${c.id}:${q.id}:Replacement`));
  assert.ok(sent.some((s) => s.method === "answerCallbackQuery"));

  await bridge.notify(c.id);
  assert.equal(sent.filter((s) => s.method === "sendMessage" && String(s.body.text).includes("What outcome")).length, 1, "never sent twice");
});

test("approvals show the draft and Approve / Decline", async () => {
  const id = "case00000001";
  const a = store.push(id, { type: "approval", tool: "GMAIL_SEND_EMAIL", channel: "email", title: "Send email", args: { recipient_email: "cs@samsung.com", subject: "Warranty claim", body: "Please replace the TV." }, reason: "Your setting: ask every time.", status: "pending" });
  await bridge.notify(id);
  const msg = sent.at(-1)!;
  assert.match(String(msg.body.text), /Needs your OK:<\/b> Send email[\s\S]*Please replace the TV\./);
  const [approve] = (msg.body.reply_markup as { inline_keyboard: { callback_data: string }[][] }).inline_keyboard[0];
  push({ callback_query: { id: "cb2", data: approve.callback_data, message: { message_id: 102, chat: { id: 42 } } } });
  await settle();
  assert.ok(calls.includes(`decide:${id}:${a.id}:true`));
});

test("a reply goes to the case it answers; strangers are ignored", async () => {
  const approvalMsg = sent.filter((x) => x.method === "sendMessage" && String(x.body.text).includes("Needs your OK")).at(-1)!;
  push({ message: { message_id: 3, chat: ME, text: "I also have the box", reply_to_message: { message_id: approvalMsg.id } } });
  push({ message: { message_id: 4, chat: { id: 999, type: "private" }, text: "/cases" } });
  await settle();
  assert.ok(calls.includes("message:case00000001:I also have the box"));
  assert.ok(!sent.some((s) => s.body.chat_id === 999), "nothing is sent to another chat");
});

test("/new starts a case, /pause pauses everything", async () => {
  push({ message: { message_id: 5, chat: ME, text: "/new Flipkart hasn't refunded my return" } });
  push({ message: { message_id: 6, chat: ME, text: "/pause" } });
  await settle();
  assert.ok(calls.includes("new:Flipkart hasn't refunded my return"));
  assert.equal(store.settings().paused, true);
});

const lastSent = () => sent.filter((x) => x.method === "sendMessage").at(-1)!;
const buttonsOf = (m: { body: Record<string, unknown> }) =>
  ((m.body.reply_markup as { inline_keyboard?: { text: string; callback_data?: string; url?: string }[][] } | undefined)?.inline_keyboard ?? []).flat();
const tap = (data: string) => push({ callback_query: { id: `cb-${data}`, data, message: { message_id: 1, chat: { id: 42 } } } });

test("typing / shows Reco's menu", () => {
  const cmds = sent.find((x) => x.method === "setMyCommands");
  assert.ok(cmds, "commands registered at start");
  const names = (cmds!.body.commands as { command: string }[]).map((c) => c.command);
  for (const c of ["cases", "new", "approvals", "apps", "pause", "resume"]) assert.ok(names.includes(c), c);
});

test("/cases lists cases as buttons; tapping one switches the chat to it", async () => {
  store.saveSettings({ paused: false });
  store.saveCase({ id: "case00000002", title: "Cult.fit membership refund", brand: "Cult.fit", kind: "Refund", status: "waiting", stage: 0, allowedRecipients: [], allowedDomains: [], createdAt: "", updatedAt: "" });
  push({ message: { message_id: 10, chat: ME, text: "/cases" } });
  await settle();
  const list = buttonsOf(lastSent());
  assert.ok(list.some((b) => b.text.includes("Cult.fit membership refund")));
  assert.ok(list.some((b) => b.text.includes("● Samsung TV warranty claim")), "needs-you cases are marked");
  tap(list.find((b) => b.text.includes("Cult.fit"))!.callback_data!);
  await settle();
  assert.match(String(lastSent().body.text), /Cult\.fit membership refund[\s\S]*Anything you send now goes to this case/);
  push({ message: { message_id: 11, chat: ME, text: "Any news from them?" } });
  await settle();
  assert.ok(calls.includes("message:case00000002:Any news from them?"), "plain text goes to the picked case");
});

test("/new asks what went wrong, and the next message starts the case", async () => {
  push({ message: { message_id: 12, chat: ME, text: "/new" } });
  await settle();
  assert.match(String(lastSent().body.text), /What went wrong\?/);
  push({ message: { message_id: 13, chat: ME, text: "Amazon sent the wrong phone colour" } });
  await settle();
  assert.ok(calls.includes("new:Amazon sent the wrong phone colour"));
});

test("/approvals sends everything waiting, with its buttons", async () => {
  store.push("case00000001", { type: "approval", tool: "GMAIL_SEND_EMAIL", channel: "email", title: "Send email", args: { body: "Second follow-up" }, reason: "Ask first.", status: "pending" });
  const before = sent.length;
  push({ message: { message_id: 14, chat: ME, text: "/approvals" } });
  await settle();
  const msgs = sent.slice(before).filter((x) => x.method === "sendMessage");
  assert.ok(msgs.some((x) => String(x.body.text).includes("Second follow-up") && buttonsOf(x).some((b) => b.text === "Approve")));
});

test("/apps shows what's connected and opens sign-in for the rest", async () => {
  push({ message: { message_id: 15, chat: ME, text: "/apps" } });
  await settle();
  const apps = buttonsOf(lastSent());
  assert.ok(apps.some((b) => b.text === "✓ Gmail connected"));
  const outlook = apps.find((b) => b.text === "Connect Outlook")!;
  tap(outlook.callback_data!);
  await settle();
  assert.ok(calls.includes("connect:outlook"));
  const signIn = buttonsOf(lastSent()).find((b) => b.url);
  assert.equal(signIn?.url, "https://connect.example/outlook", "a sign-in button that opens on the phone");
});

test("the app's 'Connect from Telegram' link opens the app list", async () => {
  push({ message: { message_id: 16, chat: ME, text: "/start apps" } });
  await settle();
  assert.ok(buttonsOf(lastSent()).some((b) => b.text === "Connect Outlook"));
});

test("a PDF sent in the chat is added to the current case", async () => {
  tap("c:case00000002"); // pick the case to talk about
  await settle();
  const before = calls.length;
  push({ message: { message_id: 20, chat: ME, caption: "Here's the invoice", document: { file_id: "F1", file_name: "invoice.pdf", file_size: 2048 } } });
  await settle();
  const after = calls.slice(before);
  assert.ok(after.includes("upload:case00000002:invoice.pdf:%PDF-1.4 invoice"), after.join(" | "));
  assert.ok(after.some((c) => c.startsWith("message:case00000002:Here's the invoice")), "the caption goes with it");
  assert.match(String(lastSent().body.text), /Got invoice\.pdf\. Added to Cult\.fit membership refund/);
});

test("a photo with no case picked starts a new case with it", async () => {
  store.saveSettings({ telegram: { ...store.settings().telegram, activeCase: undefined } });
  const before = calls.length;
  push({ message: { message_id: 21, chat: ME, text: "/new" } });
  await settle();
  push({ message: { message_id: 22, chat: ME, photo: [{ file_id: "P-small", width: 90, height: 90 }, { file_id: "P-big", width: 1280, height: 960, file_size: 90000 }] } });
  await settle();
  const after = calls.slice(before);
  assert.ok(after.some((c) => /^upload:inbox:photo-.*\.jpg:/.test(c)), after.join(" | "));
  assert.ok(after.some((c) => c.startsWith("new:I've sent photo-")));
});

test("files from other chats are ignored", async () => {
  const before = calls.length;
  push({ message: { message_id: 23, chat: { id: 999, type: "private" }, document: { file_id: "F2", file_name: "x.pdf" } } });
  await settle();
  assert.equal(calls.slice(before).filter((c) => c.startsWith("upload")).length, 0);
});

test("keyboard taps work like commands; /status gives the overview", async () => {
  push({ message: { message_id: 30, chat: ME, text: "📊 Status" } });
  await settle();
  assert.match(String(lastSent().body.text), /Samsung TV warranty claim[\s\S]*(Needs you|Waiting|Working)/);
  push({ message: { message_id: 31, chat: ME, text: "✅ Waiting" } });
  await settle();
  assert.ok(sent.filter((x) => x.method === "sendMessage").slice(-3).some((x) => buttonsOf(x).some((b) => b.text === "Approve")));
});

test("'Only what needs me' skips Reco's running updates but keeps questions", async () => {
  bridge.setLevel("needs_me");
  const before = sent.length;
  store.push("case00000001", { type: "agent", text: "I've emailed Samsung again." });
  store.push("case00000001", { type: "question", question: "Do you still have the box?", why: "", options: ["Yes", "No"], status: "pending" });
  await bridge.notify("case00000001");
  const texts = sent.slice(before).filter((x) => x.method === "sendMessage").map((x) => String(x.body.text));
  assert.ok(!texts.some((t) => t.includes("emailed Samsung again")));
  assert.ok(texts.some((t) => t.includes("Do you still have the box?")));
  bridge.setLevel("all");
});
