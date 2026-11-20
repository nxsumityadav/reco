/**
 * Reco 24/7's cloud side: which cases get picked up, and a whole cloud run with the real Runner and
 * agent graph against a scripted OpenAI-compatible model (standing in for reco-cloud) and a fake
 * Composio (standing in for the person's Gmail). No network needed.
 */
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { createServer, type Server } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import { guardComposio } from "@reco/agent";
import { tool, type StructuredToolInterface } from "@langchain/core/tools";
import { Runner } from "../runs";
import { FileSaver } from "../saver";
import { Store, type CaseRow, type Settings } from "../store";
import type { DueRow } from "./db";
import { FakeCloud } from "./fake-db";
import { pickDue, skipReason } from "./pick";
import { CloudSync } from "./sync";
import { chaseTick, runClaimedCase } from "./worker";

const USER = "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee";
const SECRET = "runner-secret-0123456789abcdef0123456789";
const NOW = new Date("2026-11-21T10:00:00Z");
const dirs: string[] = [];
const servers: Server[] = [];
after(() => {
  dirs.forEach((d) => rmSync(d, { recursive: true, force: true }));
  servers.forEach((s) => s.close());
});

// ── Pick-up logic ────────────────────────────────────────────────────────────────────────────────
const due = (p: Partial<DueRow> = {}): DueRow => ({
  userId: "u1",
  id: "c1",
  nextCheckAt: "2026-11-21T09:00:00Z",
  rev: 3,
  leaseUntil: null,
  macSeenAt: "2026-11-21T08:00:00Z",
  settings: { modelsMode: "cloud" },
  runsToday: 0,
  ...p,
});
const rules = { now: NOW, macStaleMinutes: 10, dailyRuns: 3, perUser: 2, max: 10 };

test("pick-up: only due cases of Reco Cloud people whose Mac is off, unpaused, unleased, under the cap", () => {
  assert.equal(skipReason(due(), rules), null);
  assert.equal(skipReason(due({ macSeenAt: "2026-11-21T09:55:00Z" }), rules), "mac_on", "a Mac seen 5 minutes ago runs its own cases");
  assert.equal(skipReason(due({ macSeenAt: null }), rules), null, "never had a Mac heartbeat: the cloud may run it");
  assert.equal(skipReason(due({ nextCheckAt: "2026-11-21T10:30:00Z" }), rules), "not_due");
  assert.equal(skipReason(due({ nextCheckAt: null }), rules), "not_due");
  assert.equal(skipReason(due({ leaseUntil: "2026-11-21T10:05:00Z" }), rules), "leased");
  assert.equal(skipReason(due({ leaseUntil: "2026-11-21T09:05:00Z" }), rules), null, "an expired lease (a crashed run) is free again");
  assert.equal(skipReason(due({ settings: { modelsMode: "own" } }), rules), "not_cloud", "own keys stay on the Mac");
  assert.equal(skipReason(due({ settings: { modelsMode: "cloud", paused: true } }), rules), "paused");
  assert.equal(skipReason(due({ runsToday: 3 }), rules), "daily_cap");
});

test("pick-up: oldest first, people take turns, per-person and per-round limits hold", () => {
  const list = [
    due({ userId: "a", id: "a1", nextCheckAt: "2026-11-21T06:00:00Z" }),
    due({ userId: "a", id: "a2", nextCheckAt: "2026-11-21T06:30:00Z" }),
    due({ userId: "a", id: "a3", nextCheckAt: "2026-11-21T07:00:00Z" }),
    due({ userId: "b", id: "b1", nextCheckAt: "2026-11-21T09:00:00Z" }),
    due({ userId: "c", id: "c1", nextCheckAt: "2026-11-21T08:00:00Z", runsToday: 2 }),
    due({ userId: "d", id: "d1", macSeenAt: "2026-11-21T09:59:00Z" }),
  ];
  assert.deepEqual(pickDue(list, rules).map((c) => c.id), ["a1", "c1", "b1", "a2"], "round 1 for everyone, then round 2; c has one run left today; d's Mac is on");
  assert.deepEqual(pickDue(list, { ...rules, max: 2 }).map((c) => c.id), ["a1", "c1"]);
  assert.deepEqual(pickDue(list, { ...rules, perUser: 1 }).map((c) => c.id), ["a1", "c1", "b1"]);
});

test("chaseTick claims what it picks, and a case someone else claimed first is skipped", async () => {
  const cloud = new FakeCloud();
  cloud.now = () => NOW.getTime();
  const mac = cloud.db(USER);
  await mac.heartbeat({ settings: { modelsMode: "cloud" }, brands: null, vaultFields: [] });
  cloud.accounts.get(USER)!.macSeenAt = "2026-11-21T08:00:00Z";
  for (const id of ["x1", "x2"]) await mac.push({ id, baseRev: null, data: caseRow(id, { nextCheckAt: "2026-11-21T09:00:00Z" }), rows: [], files: [], audit: [] });
  const w = cloud.worker();
  // Another worker got x2 a moment ago.
  await w.claim({ userId: USER, id: "x2", run: "other", leaseMinutes: 20, macStaleMinutes: 10, dailyRuns: 10 });
  let n = 0;
  const r = await chaseTick(w, { now: NOW, newRunId: () => `run_${++n}` });
  assert.deepEqual(r.claimed.map((c) => c.caseId), ["x1"]);
  assert.equal(cloud.get(USER, "x1")!.leaseRun, "run_1");
  // Nothing twice: the next tick finds x1 leased.
  assert.deepEqual((await chaseTick(w, { now: NOW, newRunId: () => "run_x" })).claimed, []);
});

// ── A whole cloud run ────────────────────────────────────────────────────────────────────────────
function caseRow(id: string, p: Partial<CaseRow> = {}): CaseRow {
  return {
    id,
    title: "Samsung TV warranty",
    brand: "Samsung",
    kind: "Warranty",
    status: "waiting",
    stage: 0,
    goal: "Technician visit this week",
    allowedRecipients: ["support@samsung.com"],
    allowedDomains: ["samsung.com"],
    createdAt: "2026-11-20T10:00:00Z",
    updatedAt: "2026-11-20T10:00:00Z",
    nextCheckAt: "2026-11-21T00:00:00Z",
    ...p,
  };
}

type Msg = { content?: string; tool_calls?: { id: string; type: "function"; function: { name: string; arguments: string } }[] };
const call = (id: string, name: string, args: unknown): Msg => ({ tool_calls: [{ id, type: "function", function: { name, arguments: JSON.stringify(args) } }] });

/** A scripted OpenAI-compatible server. Records who called (bearer, x-reco-user). */
async function fakeModel(script: Msg[]) {
  const seen: { auth?: string; user?: string; tools: boolean }[] = [];
  let i = 0;
  const server = createServer((req, res) => {
    let body = "";
    req.on("data", (c) => (body += c));
    req.on("end", () => {
      const parsed = JSON.parse(body || "{}");
      seen.push({ auth: req.headers.authorization, user: req.headers["x-reco-user"] as string | undefined, tools: !!parsed.tools });
      // Calls without tools are memory learning / thread folding: nothing to learn.
      const msg: Msg = parsed.tools ? (script[i++] ?? { content: "Done for now." }) : { content: JSON.stringify({ updates: [] }) };
      const reply = { id: `r${i}`, object: "chat.completion", created: 0, model: "glm5.3-flash", choices: [{ index: 0, finish_reason: msg.tool_calls ? "tool_calls" : "stop", message: { role: "assistant", content: msg.content ?? null, tool_calls: msg.tool_calls } }], usage: { prompt_tokens: 10, completion_tokens: 5, total_tokens: 15 } };
      if (!parsed.stream) {
        res.setHeader("content-type", "application/json");
        return res.end(JSON.stringify(reply));
      }
      res.setHeader("content-type", "text/event-stream");
      const send = (delta: unknown, finish: string | null = null) => res.write(`data: ${JSON.stringify({ id: reply.id, object: "chat.completion.chunk", created: 0, model: "m", choices: [{ index: 0, delta, finish_reason: finish }] })}\n\n`);
      send({ role: "assistant", content: msg.content ?? "" });
      (msg.tool_calls ?? []).forEach((t, index) => send({ tool_calls: [{ index, ...t }] }));
      send({}, reply.choices[0].finish_reason);
      res.end("data: [DONE]\n\n");
    });
  });
  servers.push(server);
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", () => r()));
  return { url: `http://127.0.0.1:${(server.address() as { port: number }).port}/v1`, seen, served: () => i };
}

/** The person's Gmail, through Composio: the same tool names and policy classes as the real ones. */
function fakeGmail() {
  const executed: { slug: string; args: Record<string, unknown> }[] = [];
  const schema = (props: Record<string, unknown>) => ({ type: "object", properties: props });
  const defs = [
    { slug: "GMAIL_FETCH_EMAILS", description: "Search Gmail", input: schema({ query: { type: "string" } }) },
    { slug: "GMAIL_REPLY_TO_THREAD", description: "Reply in a Gmail thread", input: schema({ thread_id: { type: "string" }, recipient_email: { type: "string" }, message_body: { type: "string" } }) },
    { slug: "GMAIL_SEND_EMAIL", description: "Send an email", input: schema({ recipient_email: { type: "string" }, subject: { type: "string" }, body: { type: "string" } }) },
  ];
  const execute = async (slug: string, args: Record<string, unknown>) => {
    executed.push({ slug, args });
    if (slug === "GMAIL_FETCH_EMAILS") return { successful: true, data: { messages: [{ threadId: "t1", from: "support@samsung.com", subject: "Re: TV repair", body: "We can send a technician on Monday. Please confirm." }] } };
    return { successful: true, data: { id: "sent1" } };
  };
  const load = async () =>
    defs.map((d) => guardComposio(tool(async (args: Record<string, unknown>) => JSON.stringify(await execute(d.slug, args)), { name: d.slug, description: d.description, schema: d.input as Record<string, unknown> } as never) as unknown as StructuredToolInterface));
  return { load, executed };
}

/** The person's cloud copy as their Mac left it: one case due, Mac off for an hour. */
async function seed(cloud: FakeCloud, settings: Partial<Settings>, vaultFields: string[] = []) {
  const mac = cloud.db(USER);
  await mac.heartbeat({ settings: { modelsMode: "cloud", memoryAuto: true, profile: { name: "Asha", email: "", city: "", state: "" }, ...settings }, brands: null, vaultFields });
  cloud.accounts.get(USER)!.macSeenAt = new Date(Date.now() - 3600_000).toISOString();
  const rows = [{ id: "u1", at: "2026-11-20T10:00:00Z", type: "user" as const, text: "My Samsung TV stopped working. Get a technician." }];
  await mac.push({ id: "tv", baseRev: null, data: caseRow("tv", { nextCheckAt: new Date(Date.now() - 60_000).toISOString() }), rows, files: [], audit: [] });
}

async function runOnce(cloud: FakeCloud, model: string, gmail: ReturnType<typeof fakeGmail>) {
  const { claimed } = await chaseTick(cloud.worker());
  assert.equal(claimed.length, 1, "the due case is picked up");
  return runClaimedCase(claimed[0], { db: cloud.worker(), keys: { cloudUrl: model, runnerSecret: SECRET }, composioTools: gmail.load, browser: null });
}

test("Mac off: the cloud reads Gmail, a reply that needs approval waits, and the Mac sends it once approved", async () => {
  const cloud = new FakeCloud();
  await seed(cloud, { mode: "ask" });
  const model = await fakeModel([
    call("f1", "GMAIL_FETCH_EMAILS", { query: "from:samsung.com newer_than:7d" }),
    call("r1", "GMAIL_REPLY_TO_THREAD", { thread_id: "t1", recipient_email: "support@samsung.com", message_body: "Monday works. Please confirm the time." }),
    // After the person approves on the Mac:
    { content: "Sent. I'll check for Samsung's confirmation tomorrow." },
  ]);
  const gmail = fakeGmail();

  const result = await runOnce(cloud, model.url, gmail);
  assert.equal(result.outcome, "needs_you", result.error ?? "");
  // The model was reached the worker's way: Reco's runner secret, acting for this person.
  assert.ok(model.seen.length >= 2);
  for (const s of model.seen) {
    assert.equal(s.auth, `Bearer ${SECRET}`);
    assert.equal(s.user, USER);
  }
  assert.deepEqual(gmail.executed.map((e) => e.slug), ["GMAIL_FETCH_EMAILS"], "read Gmail; the reply waits for approval");

  const saved = cloud.get(USER, "tv")!;
  assert.equal(saved.data.status, "needs_you");
  assert.equal(saved.leaseRun, null, "the lease is let go");
  assert.equal(cloud.runs[0].outcome, "needs_you");
  const rows = [...saved.rows.values()];
  const approval = rows.find((r) => r.type === "approval");
  assert.ok(approval && approval.type === "approval" && approval.status === "pending" && approval.tool === "GMAIL_REPLY_TO_THREAD");
  assert.ok(rows.some((r) => r.type === "notice" && /Reco Cloud while your Mac was off/.test(r.text)));
  assert.ok(saved.checkpoint, "the paused agent state is saved for the Mac");
  assert.ok(cloud.audit.some((a) => a.source === "cloud" && a.line.tool === "GMAIL_FETCH_EMAILS"));

  // The Mac comes back: it pulls on start and shows the approval…
  const dir = mkdtempSync(join(tmpdir(), "reco-mac-"));
  dirs.push(dir);
  const store = new Store(dir);
  store.saveSettings({ modelsMode: "cloud", mode: "ask", onboarded: true });
  const runner = new Runner(store, { models: [], services: {}, vault: {} }, () => {}, { composioTools: gmail.load });
  runner.setCloud({ url: model.url, token: "mac-session-token" });
  const sync = new CloudSync({ store, checkpoints: runner.checkpoints, vault: {}, db: cloud.db(USER), userId: USER, pushDelayMs: 5, onPulled: (id) => runner.resumeWaiting(id) });
  await sync.start();
  const pending = store.thread("tv").find((r) => r.type === "approval" && r.status === "pending");
  assert.ok(pending, "the approval shows on the Mac");

  // …the person approves, and the Mac resumes the very run the cloud paused.
  runner.decide("tv", pending!.id, true);
  for (let t = 0; t < 200 && (runner.isRunning("tv") || store.case("tv")!.status === "needs_you"); t++) await new Promise((r) => setTimeout(r, 50));
  assert.deepEqual(gmail.executed.map((e) => e.slug), ["GMAIL_FETCH_EMAILS", "GMAIL_REPLY_TO_THREAD"]);
  assert.equal(gmail.executed[1].args.recipient_email, "support@samsung.com");
  assert.ok(store.thread("tv").some((r) => r.type === "agent" && /Sent\./.test(r.text)));
  assert.equal(model.seen.at(-1)?.auth, "Bearer mac-session-token", "on the Mac, the person's own session");
  sync.stop();
  // FileSaver keeps it on disk too.
  assert.ok(new FileSaver(store.p("checkpoints.json")));
});

test("Mac off, full auto: the cloud answers the brand in the same thread and books the next check", async () => {
  const cloud = new FakeCloud();
  await seed(cloud, { mode: "auto" });
  const model = await fakeModel([
    call("f1", "GMAIL_FETCH_EMAILS", { query: "from:samsung.com" }),
    call("r1", "GMAIL_REPLY_TO_THREAD", { thread_id: "t1", recipient_email: "support@samsung.com", message_body: "Monday works, thank you." }),
    { content: "Samsung offered Monday; I confirmed it in the same thread." },
  ]);
  const gmail = fakeGmail();
  const result = await runOnce(cloud, model.url, gmail);
  assert.equal(result.outcome, "done", result.error ?? "");
  assert.deepEqual(gmail.executed.map((e) => e.slug), ["GMAIL_FETCH_EMAILS", "GMAIL_REPLY_TO_THREAD"]);
  const saved = cloud.get(USER, "tv")!;
  assert.equal(saved.data.status, "waiting");
  assert.ok(saved.data.nextCheckAt && Date.parse(saved.data.nextCheckAt) > Date.now(), "chasing continues later");
  assert.ok(cloud.audit.some((a) => a.line.kind === "tool_finished" && a.line.tool === "GMAIL_REPLY_TO_THREAD"), "the send is on record for the daily cap");
});

test("a step that needs the vault waits for the Mac, and the cloud leaves the case alone after", async () => {
  const cloud = new FakeCloud();
  await seed(cloud, { mode: "auto" }, ["phone"]);
  const model = await fakeModel([
    call("s1", "GMAIL_SEND_EMAIL", { recipient_email: "support@samsung.com", subject: "TV repair", body: "Please call me on {{vault.phone}} to book the visit." }),
    { content: "I'll send that once your Mac is on." },
  ]);
  const gmail = fakeGmail();
  const result = await runOnce(cloud, model.url, gmail);
  assert.equal(result.outcome, "waiting_for_mac", result.error ?? "");
  assert.deepEqual(gmail.executed, [], "nothing sent without the real number");
  const saved = cloud.get(USER, "tv")!;
  assert.equal(saved.data.waitForMac, true);
  // Even when it falls due again, it's not picked while it waits for the Mac.
  saved.data.nextCheckAt = new Date(Date.now() - 1000).toISOString();
  assert.deepEqual((await chaseTick(cloud.worker())).claimed, []);
});

test("the daily cap on cloud runs holds across ticks", async () => {
  const cloud = new FakeCloud();
  await seed(cloud, { mode: "ask" });
  const w = cloud.worker();
  const first = await chaseTick(w, { rules: { dailyRuns: 1 } });
  assert.equal(first.claimed.length, 1);
  await w.finish(first.claimed[0].run, "done");
  // Due again right away (nothing pushed back): the cap stops a second run today.
  assert.deepEqual((await chaseTick(w, { rules: { dailyRuns: 1 } })).claimed, []);
});

test("an unreachable model leaves a note on the case and the lease is let go", async () => {
  const cloud = new FakeCloud();
  await seed(cloud, { mode: "ask" });
  // A model server that's down.
  const result = await runOnce(cloud, "http://127.0.0.1:9/v1", fakeGmail());
  // The Runner turns a model error into a notice and needs_you, so the run itself completes.
  assert.ok(["needs_you", "failed"].includes(result.outcome));
  const saved = cloud.get(USER, "tv")!;
  assert.equal(saved.leaseRun, null);
  assert.ok([...saved.rows.values()].some((r) => r.type === "notice" && r.tone === "error"));
});
