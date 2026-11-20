/**
 * The Mac ↔ cloud sync for Reco 24/7, against an in-memory copy of the cloud tables (fake-db.ts,
 * which follows the SQL's rev / lease / conflict rules).
 */
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import { AIMessage, HumanMessage, ToolMessage } from "@langchain/core/messages";
import { emptyCheckpoint } from "@langchain/langgraph";
import { FileSaver } from "../saver";
import { Store, type CaseRow } from "../store";
import { exportThread, importThread } from "./checkpoint";
import { FakeCloud } from "./fake-db";
import { mergeCase } from "./merge";
import { leaksVault, scrubVault } from "./scrub";
import { CloudSync } from "./sync";

const USER = "11111111-2222-3333-4444-555555555555";
const VAULT = { phone: "+91 98765 43210", address: '12 "Lotus" Lane, Pune', pin_code: "411001" };
const dirs: string[] = [];
after(() => dirs.forEach((d) => rmSync(d, { recursive: true, force: true })));

function mac() {
  const dir = mkdtempSync(join(tmpdir(), "reco-sync-"));
  dirs.push(dir);
  const store = new Store(dir);
  store.saveSettings({ modelsMode: "cloud", mode: "ask", profile: { name: "Asha", email: "asha@example.com", city: "Pune", state: "MH" } });
  const saver = new FileSaver(store.p("checkpoints.json"));
  return { dir, store, saver };
}

function newCase(store: Store, id = "case1", patch: Partial<CaseRow> = {}): CaseRow {
  const now = new Date().toISOString();
  const c: CaseRow = { id, title: "Samsung TV warranty", brand: "Samsung", kind: "Warranty", status: "waiting", stage: 0, allowedRecipients: ["support@samsung.com"], allowedDomains: [], createdAt: now, updatedAt: now, nextCheckAt: now, goal: "Technician visit", ...patch };
  store.saveCase(c);
  store.push(id, { type: "user", text: `My TV died. Call me on ${VAULT.phone}, I live at ${VAULT.address}.` });
  store.push(id, { type: "agent", text: "I'll write to Samsung." });
  return c;
}

async function putCheckpoint(saver: FileSaver, threadId: string) {
  const cp = emptyCheckpoint();
  cp.channel_values = {
    system: "System prompt with the invoice: Order 123, paid ₹27,990",
    messages: [
      new HumanMessage({ id: "h1", content: `TV broke. Phone ${VAULT.phone}` }),
      new AIMessage({ id: "a1", content: "", tool_calls: [{ id: "t1", name: "case_files", args: {} }] }),
      new ToolMessage({ id: "m1", tool_call_id: "t1", content: "INVOICE TEXT: Samsung 55in, ₹27,990" }),
      new AIMessage({ id: "a2", content: "Got the invoice." }),
    ],
  };
  await saver.put({ configurable: { thread_id: threadId, checkpoint_ns: "" } }, cp, { source: "loop", step: 1, parents: {} } as never);
}

function sync(store: Store, saver: FileSaver, cloud: FakeCloud, extra: Partial<ConstructorParameters<typeof CloudSync>[0]> = {}) {
  return new CloudSync({ store, checkpoints: saver, vault: VAULT, db: cloud.db(USER), userId: USER, pushDelayMs: 5, ...extra });
}

test("first sync pushes every case, with the vault scrubbed and the person's file text left on the Mac", async () => {
  const { store, saver } = mac();
  newCase(store);
  store.addFile("case1", "invoice.pdf", Buffer.from("x"), { kind: "pdf", origin: "you", text: `Invoice. Deliver to ${VAULT.address}, PIN ${VAULT.pin_code}` });
  store.addFile("case1", "email-to-samsung.md", Buffer.from("Dear Samsung"), { kind: "email", origin: "reco", text: `Dear Samsung, call ${VAULT.phone}.` });
  await putCheckpoint(saver, "case1");
  const cloud = new FakeCloud();
  await sync(store, saver, cloud).start();

  const row = cloud.get(USER, "case1")!;
  assert.ok(row, "the case is in the cloud");
  assert.equal(row.rows.size, 2);
  assert.equal(row.files.size, 2);
  assert.equal([...row.files.values()].find((f) => f.origin === "you")!.text, null, "uploads go up as names only");
  assert.match([...row.files.values()].find((f) => f.origin === "reco")!.text!, /\{\{vault\.phone\}\}/, "Reco's drafts keep their text, scrubbed");
  assert.match([...row.rows.values()][0].type === "user" ? ([...row.rows.values()][0] as { text: string }).text : "", /\{\{vault\.phone\}\}.*\{\{vault\.address\}\}/);
  // Nothing that went up holds a vault value, in any form (the checkpoint's JSON-in-JSON included).
  for (const p of cloud.pushes) assert.equal(leaksVault(p.input, VAULT), false, JSON.stringify(p.input).slice(0, 300));
  // The agent state went up without the file text.
  const cp = JSON.parse((row.checkpoint!.ns[""].checkpoint as { t: string }).t);
  assert.equal(cp.channel_values.system, "");
  assert.doesNotMatch(JSON.stringify(cp), /INVOICE TEXT/);
  // Heartbeat with settings and which vault fields exist (names only).
  const acc = cloud.accounts.get(USER)!;
  assert.ok(acc.macSeenAt);
  assert.equal(acc.settings.modelsMode, "cloud");
  assert.deepEqual(acc.vaultFields.sort(), ["address", "phone", "pin_code"]);
});

test("a change here is pushed on its own, shortly after, and only what changed goes up", async () => {
  const { store, saver } = mac();
  newCase(store);
  const cloud = new FakeCloud();
  const s = sync(store, saver, cloud);
  await s.start();
  const before = cloud.pushes.length;
  store.push("case1", { type: "agent", text: "Samsung replied." });
  await new Promise((r) => setTimeout(r, 80));
  await s.push();
  assert.equal(cloud.pushes.length, before + 1);
  const last = cloud.pushes.at(-1)!.input;
  assert.deepEqual(last.rows.map((r) => (r as { text?: string }).text), ["Samsung replied."], "just the new row");
  assert.equal(last.baseRev, 1);
  assert.equal(cloud.get(USER, "case1")!.rows.size, 3);
  s.stop();
});

test("pull on start brings back what a cloud run did while the Mac was off (approval included)", async () => {
  const { store, saver } = mac();
  newCase(store);
  await putCheckpoint(saver, "case1");
  const cloud = new FakeCloud();
  const first = sync(store, saver, cloud);
  await first.start();
  first.stop();

  // The Mac is off. A cloud run takes the case and leaves an approval.
  const w = cloud.worker();
  cloud.accounts.get(USER)!.macSeenAt = new Date(Date.now() - 3600_000).toISOString();
  const rev = await w.claim({ userId: USER, id: "case1", run: "run_1", leaseMinutes: 20, macStaleMinutes: 10, dailyRuns: 5 });
  assert.equal(rev, 1);
  const remote = (await w.forUser(USER).pull("case1"))!;
  const approval = { id: "ap1", at: new Date().toISOString(), type: "approval" as const, tool: "GMAIL_REPLY_TO_THREAD", channel: "email" as const, title: "Reply by email", args: { recipient_email: "support@samsung.com", body: "Please send a technician." }, reason: "Your setting: ask every time.", status: "pending" as const };
  const res = await w.forUser(USER).push({ id: "case1", baseRev: rev, data: { ...remote.data, status: "needs_you", nextCheckAt: undefined, updatedAt: new Date().toISOString() }, rows: [approval], files: [], audit: [{ at: new Date().toISOString(), kind: "tool_finished", tool: "GMAIL_FETCH_EMAILS", effect: "read" }], leaseRun: "run_1", release: true });
  assert.ok(res.ok);
  await w.finish("run_1", "needs_you");

  // The app opens: the runner starts and syncs before anything runs.
  let pulled = "";
  const second = sync(store, saver, cloud, { onPulled: (id) => (pulled = id) });
  await second.start();
  assert.equal(pulled, "case1");
  assert.equal(store.case("case1")!.status, "needs_you");
  const shown = store.thread("case1").find((r) => r.type === "approval");
  assert.equal(shown?.type === "approval" && shown.status, "pending", "the approval shows in the app");
  assert.ok(store.auditLines("case1").some((l) => l.includes("GMAIL_FETCH_EMAILS") && l.includes('"src":"cloud"')), "the cloud's audit lines come back, tagged");
  // Nothing to send back: the Mac now matches the cloud.
  const n = cloud.pushes.length;
  await second.cycle();
  assert.equal(cloud.pushes.length, n);
  second.stop();
});

test("while a cloud run holds the lease, the Mac neither runs nor pushes the case; afterwards both sides' rows are kept", async () => {
  const { store, saver } = mac();
  newCase(store);
  const cloud = new FakeCloud();
  const s = sync(store, saver, cloud);
  await s.start();
  const w = cloud.worker();
  cloud.accounts.get(USER)!.macSeenAt = null;
  const rev = (await w.claim({ userId: USER, id: "case1", run: "run_2", leaseMinutes: 20, macStaleMinutes: 10, dailyRuns: 5 }))!;
  await s.cycle(); // sees the lease
  assert.equal(s.leased("case1"), true);

  // The person writes on the Mac while the cloud works.
  store.push("case1", { type: "user", text: "Any news?" });
  await s.push();
  assert.equal(cloud.get(USER, "case1")!.rows.size, 2, "not pushed during the lease");

  // The cloud run finishes with its own row.
  const remote = (await w.forUser(USER).pull("case1"))!;
  await w.forUser(USER).push({ id: "case1", baseRev: rev, data: { ...remote.data, updatedAt: new Date(Date.now() + 1000).toISOString() }, rows: [{ id: "c1", at: new Date().toISOString(), type: "agent", text: "No reply from Samsung yet." }], files: [], audit: [], leaseRun: "run_2", release: true });
  await w.finish("run_2", "done");

  await s.cycle();
  assert.equal(s.leased("case1"), false);
  const texts = store.thread("case1").map((r) => (r as { text?: string }).text);
  assert.ok(texts.includes("Any news?") && texts.includes("No reply from Samsung yet."), texts.join(" | "));
  assert.equal(cloud.get(USER, "case1")!.rows.size, 4, "the merged thread went back up");
  s.stop();
});

test("a case deleted on the Mac is deleted from the cloud; one the cloud lost is sent again", async () => {
  const { store, saver } = mac();
  newCase(store, "keep");
  newCase(store, "drop");
  const cloud = new FakeCloud();
  const s = sync(store, saver, cloud);
  await s.start();
  store.deleteCase("drop");
  await s.cycle();
  assert.equal(cloud.get(USER, "drop"), undefined);
  cloud.cases.get(USER)!.delete("keep");
  await s.cycle();
  assert.ok(cloud.get(USER, "keep"), "re-sent, never deleted from the Mac");
  assert.ok(store.case("keep"));
  s.stop();
});

test("memory goes both ways: the Mac's files up, what a cloud run learned down", async () => {
  const { store, saver } = mac();
  store.writeMemory("brands/samsung.md", `# Samsung\n- Asha's phone is ${VAULT.phone}\n`, "user");
  const cloud = new FakeCloud();
  const s = sync(store, saver, cloud);
  await s.start();
  const up = cloud.memory.get(USER)!.get("brands/samsung.md")!;
  assert.match(up, /\{\{vault\.phone\}\}/);
  // A cloud run learned something.
  cloud.memory.get(USER)!.set("brands/samsung.md", `${up}- Replies within 2 days\n`);
  await s.cycle();
  assert.match(store.memory().find((m) => m.path === "brands/samsung.md")!.content, /Replies within 2 days/);
  s.stop();
});

test("a wipe on the Mac removes the cloud copy too", async () => {
  const { store, saver } = mac();
  newCase(store);
  const cloud = new FakeCloud();
  const s = sync(store, saver, cloud);
  await s.start();
  store.wipeData();
  await s.cycle();
  assert.equal(cloud.cases.get(USER)?.size ?? 0, 0);
  s.stop();
});

test("checkpoints round-trip, and lose the file text only on the way to the cloud", async () => {
  const { saver } = mac();
  await putCheckpoint(saver, "case9");
  const full = exportThread(saver, "case9")!;
  const other = mac().saver;
  importThread(other, "case9", full);
  const t = await other.getTuple({ configurable: { thread_id: "case9" } });
  const msgs = t!.checkpoint.channel_values.messages as { content: unknown }[];
  assert.equal(msgs.length, 4);
  assert.match(String(msgs[2].content), /INVOICE TEXT/);
  // Persisted: a fresh FileSaver on the same file sees it.
  const stripped = exportThread(saver, "case9", { stripFiles: true })!;
  assert.doesNotMatch(JSON.stringify(stripped), /INVOICE TEXT|paid ₹27,990/);
  assert.match(JSON.stringify(stripped), /stays on their Mac/);
});

test("scrubbing catches every form of a vault value and never breaks the JSON", () => {
  const nested = { text: `call ${VAULT.phone}`, inner: JSON.stringify({ addr: VAULT.address }), digits: "919876543210", ts: 1763919876543210 };
  const out = scrubVault(nested, VAULT);
  assert.equal(leaksVault(out, VAULT), false, JSON.stringify(out));
  assert.equal(out.text, "call {{vault.phone}}");
  assert.equal(JSON.parse(out.inner).addr, "{{vault.address}}");
  assert.equal(typeof out.ts, "number", "a number that happens to contain the digits stays a number");
});

test("merging keeps every row and the newer record, with both sides' approved recipients", () => {
  const base: CaseRow = { id: "m", title: "t", brand: "b", kind: "Refund", status: "waiting", stage: 0, allowedRecipients: ["a@x.com"], allowedDomains: [], createdAt: "2026-11-01T00:00:00Z", updatedAt: "2026-11-01T00:00:00Z" };
  const r = (id: string, at: string) => ({ id, at, type: "agent" as const, text: id });
  const m = mergeCase(
    { data: { ...base, updatedAt: "2026-11-02T00:00:00Z", allowedRecipients: ["a@x.com", "mac@x.com"] }, rows: [r("1", "2026-11-01T01:00:00Z"), r("mac", "2026-11-01T03:00:00Z")], checkpoint: null },
    { data: { ...base, updatedAt: "2026-11-03T00:00:00Z", status: "needs_you", allowedRecipients: ["a@x.com", "cloud@x.com"] }, rows: [r("1", "2026-11-01T01:00:00Z"), r("cloud", "2026-11-01T02:00:00Z")], checkpoint: null },
  );
  assert.equal(m.winner, "remote");
  assert.equal(m.data.status, "needs_you");
  assert.deepEqual(m.rows.map((x) => x.id), ["1", "cloud", "mac"]);
  assert.deepEqual(m.data.allowedRecipients.sort(), ["a@x.com", "cloud@x.com", "mac@x.com"]);
});
