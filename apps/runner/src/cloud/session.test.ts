/**
 * Telegram and brand mail while the Mac is off: cloud sessions with the real Runner, agent graph and
 * TelegramBridge, against a scripted model, a fake Gmail and a fake api.telegram.org.
 */
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import { FileSaver } from "../saver";
import { Store, type CaseRow } from "../store";
import { TelegramBridge } from "../telegram";
import { FakeCloud } from "./fake-db";
import { runSession } from "./session";
import { CloudSync } from "./sync";
import { call, closeAll, fakeGmail, fakeModel, fakeTelegram } from "./test-kit";
import { chaseTick, runClaimedCase } from "./worker";

const USER = "bbbbbbbb-cccc-dddd-eeee-ffffffffffff";
const SECRET = "runner-secret-0123456789abcdef0123456789";
const CHAT = 4242;
const dirs: string[] = [];
after(() => {
  closeAll();
  dirs.forEach((d) => rmSync(d, { recursive: true, force: true }));
});

function caseRow(id: string, p: Partial<CaseRow> = {}): CaseRow {
  return { id, title: "Samsung TV warranty", brand: "Samsung", kind: "Warranty", status: "waiting", stage: 0, goal: "Technician visit", allowedRecipients: ["support@samsung.com"], allowedDomains: ["samsung.com"], createdAt: "2026-11-20T10:00:00Z", updatedAt: "2026-11-20T10:00:00Z", ...p };
}

/** The person's cloud copy, their Mac off for an hour, Telegram paired. */
async function seed(p: Partial<CaseRow> = {}, mode: "ask" | "auto" = "ask") {
  const cloud = new FakeCloud();
  const mac = cloud.db(USER);
  await mac.heartbeat({ settings: { modelsMode: "cloud", mode, memoryAuto: false, profile: { name: "Asha", email: "", city: "", state: "" } }, brands: null, vaultFields: [] });
  cloud.accounts.get(USER)!.macSeenAt = new Date(Date.now() - 3600_000).toISOString();
  await mac.push({ id: "tv", baseRev: null, data: caseRow("tv", p), rows: [{ id: "u1", at: "2026-11-20T10:00:00Z", type: "user", text: "My TV broke. Get a technician." }], files: [], audit: [] });
  cloud.telegram.set(USER, { token: "123456:test-token-abcdefghijklmnopqrstuvwxyz", state: { chatId: CHAT, chatName: "@asha" } });
  return cloud;
}

const deps = (cloud: FakeCloud, model: string, gmail: ReturnType<typeof fakeGmail>, telegramApi: string) => ({
  db: cloud.worker(),
  keys: { cloudUrl: model, runnerSecret: SECRET },
  composioTools: gmail.load,
  composioClient: gmail.client,
  telegramApi,
  browser: null,
  timeoutMs: 60_000,
});

test("Mac off: the approval reaches Telegram, the person approves there, and the cloud sends the reply", async () => {
  const cloud = await seed({ nextCheckAt: new Date(Date.now() - 60_000).toISOString() });
  const model = await fakeModel([
    call("f1", "GMAIL_FETCH_EMAILS", { query: "from:samsung.com" }),
    call("r1", "GMAIL_REPLY_TO_THREAD", { thread_id: "t1", recipient_email: "support@samsung.com", message_body: "Monday works." }),
    { content: "Sent. I'll check for Samsung's confirmation tomorrow." },
  ]);
  const gmail = fakeGmail();
  const tg = await fakeTelegram();

  // The scheduled check runs in the cloud and pauses on the reply…
  const { claimed } = await chaseTick(cloud.worker());
  const r1 = await runClaimedCase(claimed[0], deps(cloud, model.url, gmail, tg.base));
  assert.equal(r1.outcome, "needs_you", r1.error ?? "");
  // …and the approval goes to the person's Telegram, from the cloud.
  const ask = tg.calls.find((c) => c.method === "sendMessage" && /Needs your OK/.test(String(c.body.text)));
  assert.ok(ask, tg.sent().join(" | "));
  assert.equal(ask.body.chat_id, CHAT);
  const approval = [...cloud.get(USER, "tv")!.rows.values()].find((r) => r.type === "approval")!;

  // They tap Approve. Telegram calls the webhook, which queues the update.
  cloud.queueTelegram(USER, { update_id: 1, callback_query: { id: "cb1", data: `a:tv:${approval.id}:1`, message: { message_id: 1000, chat: { id: CHAT } } } });
  const s = await runSession(USER, deps(cloud, model.url, gmail, tg.base));
  assert.equal(s.started, true);
  assert.equal(s.updates, 1);
  assert.equal(s.error, undefined);

  assert.deepEqual(gmail.executed.filter((e) => e.slug.startsWith("GMAIL_REPLY")).map((e) => e.args.recipient_email), ["support@samsung.com"], "the reply went out");
  assert.ok(tg.calls.some((c) => c.method === "answerCallbackQuery"), "the button press was answered");
  assert.ok(tg.sent().some((t) => /Sent\./.test(t)), "Reco's reply reached Telegram");
  const saved = cloud.get(USER, "tv")!;
  assert.ok([...saved.rows.values()].some((r) => r.type === "agent" && /Sent\./.test(r.text)), "saved back to the cloud copy");
  assert.equal(saved.leaseRun, null, "the session let go of the case");
  assert.equal(cloud.sessions.size, 0);

  // The Mac comes back: it pulls the case, and its own bridge sends none of it again.
  const dir = mkdtempSync(join(tmpdir(), "reco-mac-"));
  dirs.push(dir);
  const store = new Store(dir);
  const bridge = new TelegramBridge("123456:test-token-abcdefghijklmnopqrstuvwxyz", store, () => ({}) as never, tg.base, { receive: "push", state: { get: () => ({ chatId: CHAT }), set: () => {} } });
  const sync = new CloudSync({ store, checkpoints: new FileSaver(store.p("checkpoints.json")), vault: {}, db: cloud.db(USER), userId: USER, onPulled: (id) => bridge.markSeen(store.thread(id).map((r) => r.id)) });
  await sync.start();
  sync.stop();
  const before = tg.sent().length;
  await bridge.notify("tv");
  assert.equal(tg.sent().length, before, "nothing is sent twice");
});

test("Mac off: a brand's new email wakes the case from the cloud, and its question reaches Telegram", async () => {
  const cloud = await seed({ nextCheckAt: new Date(Date.now() + 86_400_000).toISOString(), allowedDomains: ["flipkart.com"], allowedRecipients: ["cs@flipkart.com"], title: "Flipkart refund", brand: "Flipkart" });
  const model = await fakeModel([call("q1", "ask_user", { question: "What's your invoice number?", options: ["I'll send it"], accept_files: true })]);
  const gmail = fakeGmail([{ messageId: "m1", threadId: "t9", sender: "Flipkart Support <cs@flipkart.com>", subject: "Please share the invoice", messageTimestamp: String(Date.now()) }]);
  const tg = await fakeTelegram();

  const s = await runSession(USER, deps(cloud, model.url, gmail, tg.base));
  assert.equal(s.error, undefined);
  const saved = cloud.get(USER, "tv")!;
  const rows = [...saved.rows.values()];
  assert.ok(rows.some((r) => r.type === "notice" && /New email from Flipkart Support/.test(r.text)));
  assert.ok(rows.some((r) => r.type === "question" && r.status === "pending"));
  assert.equal(saved.data.status, "needs_you");
  assert.ok(tg.sent().some((t) => /New email from/.test(t)), tg.sent().join(" | "));
  assert.ok(tg.sent().some((t) => /invoice number/.test(t)));
  assert.ok(cloud.mailSeenIds.get(USER)?.has("m1"), "the cloud's mail-seen is shared with the Mac");

  // Five minutes later: the same email doesn't wake the case again.
  const served = model.served();
  await runSession(USER, deps(cloud, model.url, gmail, tg.base));
  assert.equal(model.served(), served);
});

test("files sent in Telegram wait for the Mac; the Mac can't read the queue while a session runs", async () => {
  const cloud = await seed();
  cloud.queueTelegram(USER, { update_id: 7, message: { message_id: 5, chat: { id: CHAT, type: "private" }, document: { file_id: "f1", file_name: "invoice.pdf" } } });
  const model = await fakeModel([]);
  const tg = await fakeTelegram();
  const s = await runSession(USER, deps(cloud, model.url, fakeGmail(), tg.base));
  assert.equal(s.updates, 0, "the cloud leaves files alone");
  assert.equal(cloud.updates[0].claimedBy, null);
  // A session in progress: the Mac gets nothing until it ends.
  cloud.sessions.set(USER, { run: "x", until: Date.now() + 60_000 });
  assert.deepEqual(await cloud.db(USER).takeTelegram("mac"), []);
  cloud.sessions.clear();
  const forMac = await cloud.db(USER).takeTelegram("mac");
  assert.equal(forMac.length, 1, "the Mac picks the file up when it's back");
});

test("no session while the Mac is on, or while another session runs", async () => {
  const cloud = await seed();
  cloud.accounts.get(USER)!.macSeenAt = new Date().toISOString();
  const model = await fakeModel([]);
  const tg = await fakeTelegram();
  assert.equal((await runSession(USER, deps(cloud, model.url, fakeGmail(), tg.base))).started, false);
  cloud.accounts.get(USER)!.macSeenAt = null;
  cloud.sessions.set(USER, { run: "other", until: Date.now() + 60_000 });
  assert.equal((await runSession(USER, deps(cloud, model.url, fakeGmail(), tg.base))).started, false);
});
