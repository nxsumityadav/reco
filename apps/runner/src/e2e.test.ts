/**
 * End-to-end: the bundled runner, a real HTTP API, LangChain's OpenAI client, LangGraph and
 * file storage, against a scripted OpenAI-compatible model server. No network needed.
 *
 *   pnpm --filter @reco/runner build && pnpm --filter @reco/runner test
 */
import assert from "node:assert/strict";
import { spawn, type ChildProcess } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { createServer, type Server } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, test } from "node:test";

let model: Server;
let runner: ChildProcess;
let base = "";
const token = "test-token";
const dir = mkdtempSync(join(tmpdir(), "reco-e2e-"));
const seen: unknown[] = [];

// Scripted replies, in order. Each is an OpenAI chat.completions "message".
const script = [
  { tool_calls: [{ id: "c1", type: "function", function: { name: "case_update", arguments: JSON.stringify({ title: "Samsung TV warranty claim", brand: "Flipkart", kind: "Warranty" }) } }] },
  { tool_calls: [{ id: "c2", type: "function", function: { name: "ask_user", arguments: JSON.stringify({ question: "Do you have the invoice?", why: "Brands ask for it first.", options: ["Yes", "No"], accept_files: true }) } }] },
  { content: "Thanks. The invoice shows delivery on 14 Aug [1]. I'll write to Flipkart next.\n\nSources:\n1. invoice.txt" },
  // A second case: two questions asked together.
  {
    tool_calls: [
      { id: "q1", type: "function", function: { name: "ask_user", arguments: JSON.stringify({ question: "Which brand?", why: "To find contacts.", options: ["Amazon", "Flipkart"] }) } },
      { id: "q2", type: "function", function: { name: "ask_user", arguments: JSON.stringify({ question: "What outcome?", why: "To plan.", options: ["Refund", "Replacement"] }) } },
    ],
  },
  { content: "Got it: a refund from Amazon. I'll draft the first message." },
  // A third case: the user replies instead of answering.
  { tool_calls: [{ id: "q3", type: "function", function: { name: "ask_user", arguments: JSON.stringify({ question: "Refund or replacement?", options: ["Refund", "Replacement"] }) } }] },
  { content: "A replacement it is. I'll ask Croma for one." },
  // A fourth case: a plan, approved, worked through to the end.
  {
    tool_calls: [
      {
        id: "p1",
        type: "function",
        function: {
          name: "propose_plan",
          arguments: JSON.stringify({
            title: "Get a refund for the double charge",
            plan: "## Goal\nRefund the duplicate ₹999 charge.\n\n## Approach\n1. Email support.\n2. Confirm the refund.",
            steps: ["Email Swiggy support", "Confirm the refund"],
          }),
        },
      },
    ],
  },
  {
    tool_calls: [
      { id: "s1", type: "function", function: { name: "plan_step", arguments: JSON.stringify({ step: 1, status: "done" }) } },
      { id: "s2", type: "function", function: { name: "plan_step", arguments: JSON.stringify({ step: 2, status: "done" }) } },
    ],
  },
  { content: "Both steps are done. Can you confirm the refund reached you?" },
  { content: "Still waiting on Swiggy." },
  // A fifth case: the user says they'll send the email themselves, so the plan stops.
  {
    tool_calls: [
      {
        id: "p2",
        type: "function",
        function: {
          name: "propose_plan",
          arguments: JSON.stringify({ title: "Refund the Pro plan", plan: "## Goal\nRefund ₹999.", steps: ["Email support", "Escalate to grievance officer"] }),
        },
      },
    ],
  },
  {
    tool_calls: [
      { id: "h1", type: "function", function: { name: "plan_step", arguments: JSON.stringify({ step: 1, status: "yours" }) } },
      { id: "h2", type: "function", function: { name: "plan_hold", arguments: JSON.stringify({ reason: "You're sending the email yourself" }) } },
    ],
  },
  { content: "Okay, I'll wait until you tell me how it went." },
];

function chatReply(i: number) {
  const msg = script[Math.min(i, script.length - 1)];
  return {
    id: `x${i}`,
    object: "chat.completion",
    created: 0,
    model: "mock",
    choices: [{ index: 0, finish_reason: msg.tool_calls ? "tool_calls" : "stop", message: { role: "assistant", content: msg.content ?? null, tool_calls: msg.tool_calls } }],
    usage: { prompt_tokens: 1, completion_tokens: 1, total_tokens: 2 },
  };
}

async function api(path: string, init?: RequestInit) {
  const r = await fetch(base + path, { ...init, headers: { authorization: `Bearer ${token}`, "content-type": "application/json", ...(init?.headers ?? {}) } });
  return r.json();
}

async function until<T>(fn: () => Promise<T>, ok: (v: T) => boolean, ms = 15_000) {
  const t0 = Date.now();
  for (;;) {
    const v = await fn();
    if (ok(v)) return v;
    if (Date.now() - t0 > ms) throw new Error(`timed out: ${JSON.stringify(v).slice(0, 3000)}`);
    await new Promise((r) => setTimeout(r, 150));
  }
}

before(async () => {
  let n = 0;
  model = createServer((req, res) => {
    let body = "";
    req.on("data", (c) => (body += c));
    req.on("end", () => {
      const parsed = JSON.parse(body || "{}");
      res.setHeader("content-type", "application/json");
      // The memory step is the only call made without tools.
      if (!parsed.tools) {
        const learned = { updates: [{ path: "brands/flipkart.md", facts: ["Asks for the invoice before anything else"] }] };
        return res.end(JSON.stringify({ id: "mem", object: "chat.completion", created: 0, model: "mock", choices: [{ index: 0, finish_reason: "stop", message: { role: "assistant", content: JSON.stringify(learned) } }] }));
      }
      seen.push(parsed);
      const reply = chatReply(n++);
      if (!parsed.stream) return res.end(JSON.stringify(reply));
      // Stream it the way OpenAI-compatible servers do: content in pieces, tool calls, then usage.
      res.setHeader("content-type", "text/event-stream");
      const msg = reply.choices[0].message;
      const send = (delta: unknown, finish: string | null = null) =>
        res.write(`data: ${JSON.stringify({ id: reply.id, object: "chat.completion.chunk", created: 0, model: "mock", choices: [{ index: 0, delta, finish_reason: finish }] })}\n\n`);
      send({ role: "assistant", content: "" });
      if (msg.content) for (const piece of msg.content.match(/.{1,12}/gs) ?? []) send({ content: piece });
      (msg.tool_calls ?? []).forEach((t: { id: string; function: { name: string; arguments: string } }, index: number) =>
        send({ tool_calls: [{ index, id: t.id, type: "function", function: { name: t.function.name, arguments: t.function.arguments } }] }),
      );
      send({}, reply.choices[0].finish_reason);
      res.write(`data: ${JSON.stringify({ id: reply.id, object: "chat.completion.chunk", created: 0, model: "mock", choices: [], usage: { prompt_tokens: 100, completion_tokens: 10, total_tokens: 110 } })}\n\n`);
      res.end("data: [DONE]\n\n");
    });
  });
  await new Promise<void>((r) => model.listen(0, "127.0.0.1", () => r()));
  const modelPort = (model.address() as { port: number }).port;

  const port = 18000 + Math.floor(Math.random() * 2000);
  base = `http://127.0.0.1:${port}`;
  runner = spawn(process.execPath, [join(import.meta.dirname, "../dist/runner.mjs")], {
    env: {
      ...process.env,
      RECO_PORT: String(port),
      RECO_TOKEN: token,
      RECO_DATA_DIR: dir,
      RECO_SECRETS: JSON.stringify({
        models: [{ provider: "custom", model: "mock", apiKey: "sk-test", baseUrl: `http://127.0.0.1:${modelPort}/v1` }],
        services: {},
        vault: { phone: "+91 98765 43210" },
      }),
    },
    stdio: ["pipe", "pipe", "pipe"],
  });
  runner.stderr?.on("data", (d) => process.stderr.write(d));
  await until(() => fetch(`${base}/health`, { headers: { authorization: `Bearer ${token}` } }).then((r) => r.ok).catch(() => false), Boolean);
});

after(() => {
  runner?.kill();
  model?.close();
  rmSync(dir, { recursive: true, force: true });
});

test("rejects requests without the launch token", async () => {
  const r = await fetch(`${base}/state`);
  assert.equal(r.status, 401);
});

test("a real case: intake, case naming, clarifying question with upload, resume, cited answer", async () => {
  const created = await api("/cases", { method: "POST", body: JSON.stringify({ text: "My Samsung TV from Flipkart has lines on the screen" }) });
  const id = created.id as string;

  // The model names the case, then pauses with a question that accepts files.
  const paused = await until(
    () => api(`/cases/${id}`),
    (v) => v.thread.some((r: { type: string }) => r.type === "question"),
  );
  assert.equal(paused.case.title, "Samsung TV warranty claim");
  assert.equal(paused.case.brand, "Flipkart");
  assert.equal(paused.case.status, "needs_you");
  const q = paused.thread.find((r: { type: string }) => r.type === "question");
  assert.equal(q.acceptFiles, true);
  const steps = paused.thread.find((r: { type: string }) => r.type === "tools");
  assert.equal(steps.steps[0].label, "Updated the case");
  assert.equal(typeof steps.steps[0].secs, "number");

  // The first model call saw the guardrails, and never the vault value.
  const firstPrompt = JSON.stringify(seen[0]);
  assert.match(firstPrompt, /You are Reco/);
  assert.match(firstPrompt, /\{\{vault\.phone\}\}/);
  assert.ok(!firstPrompt.includes("98765"), "the phone number never reaches the model");

  // Upload a file with the answer, then resume.
  const form = new FormData();
  form.append("caseId", id);
  form.append("file", new Blob(["Invoice: delivered 14 Aug 2026"], { type: "text/plain" }), "invoice.txt");
  const uploaded = await fetch(`${base}/files`, { method: "POST", body: form, headers: { authorization: `Bearer ${token}` } }).then((r) => r.json());
  assert.equal(uploaded[0].name, "invoice.txt");
  await api(`/cases/${id}/rows/${q.id}/answer`, { method: "POST", body: JSON.stringify({ answer: "Yes", fileIds: [uploaded[0].id] }) });

  const done = await until(
    () => api(`/cases/${id}`),
    (v) => v.thread.some((r: { type: string }) => r.type === "agent") && !v.case.running,
  );
  const reply = done.thread.find((r: { type: string }) => r.type === "agent");
  assert.match(reply.text, /delivery on 14 Aug \[1\]/);
  assert.deepEqual(reply.sources.map((s: { title: string }) => s.title), ["invoice.txt"]);
  assert.match(reply.sources[0].excerpt, /delivered 14 Aug 2026/, "the citation quotes the file");
  assert.equal(done.case.status, "waiting");
  assert.equal(done.files.length, 1);

  // After the run, Reco saved what it learned to a real memory file.
  const mem = await until(
    () => api("/memory"),
    (m) => m.files.some((f: { path: string }) => f.path === "brands/flipkart.md"),
  );
  assert.match(mem.files.find((f: { path: string }) => f.path === "brands/flipkart.md").content, /- Asks for the invoice before anything else/);
  assert.match(mem.files.find((f: { path: string }) => f.path === "MEMORY.md").content, /\(brands\/flipkart\.md\)/);

  // State lists the case; nothing is pending any more.
  const state = await api("/state");
  assert.equal(state.cases.length, 1);
  assert.equal(state.approvals.length, 0);
});

test("onboarding answers become memory, and never include private details", async () => {
  const r = await api("/onboarding", {
    method: "POST",
    body: JSON.stringify({
      profile: { name: "Asha Rao", email: "asha@example.com", city: "Pune", state: "Maharashtra" },
      prefs: { tone: "firm", language: "English", shops: ["Flipkart", "Swiggy"], publicPosts: false },
    }),
  });
  assert.equal(r.settings.onboarded, true);
  assert.deepEqual(r.memory, ["profile.md", "preferences.md"]);
  const m = await api("/memory");
  const file = (p: string) => m.files.find((f: { path: string }) => f.path === p)?.content ?? "";
  assert.match(file("profile.md"), /Lives in Pune, Maharashtra, India/);
  assert.match(file("profile.md"), /Maharashtra State Consumer Disputes Redressal Commission/);
  assert.match(file("preferences.md"), /Shops most at Flipkart, Swiggy/);
  assert.match(file("preferences.md"), /Never post publicly/);
  assert.ok(!JSON.stringify(m.files).includes("asha@example.com"), "email stays out of memory");
  assert.match(file("MEMORY.md"), /\(profile\.md\)/);
  assert.match(file("MEMORY.md"), /\(preferences\.md\)/);

  // Running it again doesn't duplicate facts.
  await api("/onboarding", { method: "POST", body: JSON.stringify({}) });
  const again = await api("/memory");
  const profile = again.files.find((f: { path: string }) => f.path === "profile.md").content as string;
  assert.equal(profile.match(/Lives in Pune/g)?.length, 1);
});

test("memory files are real markdown on disk and editable", async () => {
  await api("/memory", { method: "PUT", body: JSON.stringify({ path: "preferences.md", content: "# Preferences\n\n- Firm and polite\n" }) });
  const m = await api("/memory");
  assert.ok(m.files.some((f: { path: string; content: string }) => f.path === "preferences.md" && f.content.includes("Firm")));
  const bad = await fetch(`${base}/memory`, { method: "PUT", headers: { authorization: `Bearer ${token}`, "content-type": "application/json" }, body: JSON.stringify({ path: "../escape.md", content: "x" }) });
  assert.equal(bad.status, 400);
});

test("questions asked together show at once and can be answered in any order", async () => {
  const created = await api("/cases", { method: "POST", body: JSON.stringify({ text: "I was charged twice" }) });
  const id = created.id as string;
  const paused = await until(
    () => api(`/cases/${id}`),
    (v) => v.thread.filter((r: { type: string }) => r.type === "question").length === 2 && !v.case.running,
  );
  const [brand, outcome] = paused.thread.filter((r: { type: string }) => r.type === "question");
  assert.equal(brand.question, "Which brand?");
  assert.equal(outcome.question, "What outcome?");
  assert.equal(brand.waiting, true, "the agent waits on the first one");

  // Answer the second first: nothing runs yet.
  await api(`/cases/${id}/rows/${outcome.id}/answer`, { method: "POST", body: JSON.stringify({ answer: "Refund" }) });
  const mid = await api(`/cases/${id}`);
  assert.equal(mid.case.running, false);
  assert.ok(!mid.thread.some((r: { type: string }) => r.type === "agent"));

  // Answer the first: the agent resumes, takes both answers, and replies.
  await api(`/cases/${id}/rows/${brand.id}/answer`, { method: "POST", body: JSON.stringify({ answer: "Amazon" }) });
  const done = await until(
    () => api(`/cases/${id}`),
    (v) => v.thread.some((r: { type: string }) => r.type === "agent") && !v.case.running,
  );
  assert.match(done.thread.find((r: { type: string }) => r.type === "agent").text, /refund from Amazon/);
  const asked = JSON.stringify(seen[seen.length - 1]);
  assert.match(asked, /The user answered: Amazon/);
  assert.match(asked, /The user answered: Refund/);
});

test("replying instead of answering hides the questions and the agent reads the reply", async () => {
  const created = await api("/cases", { method: "POST", body: JSON.stringify({ text: "My Croma fridge is leaking" }) });
  const id = created.id as string;
  await until(
    () => api(`/cases/${id}`),
    (v) => v.thread.some((r: { type: string; status: string }) => r.type === "question" && r.status === "pending") && !v.case.running,
  );
  await api(`/cases/${id}/messages`, { method: "POST", body: JSON.stringify({ text: "Just get me a new one" }) });
  const done = await until(
    () => api(`/cases/${id}`),
    (v) => v.thread.some((r: { type: string }) => r.type === "agent") && !v.case.running,
  );
  const q = done.thread.find((r: { type: string }) => r.type === "question");
  assert.equal(q.status, "skipped");
  assert.match(JSON.stringify(seen[seen.length - 1]), /They wrote instead:\) Just get me a new one/);
});

test("a plan is approved, worked through step by step, and every run sees its progress", async () => {
  const created = await api("/cases", { method: "POST", body: JSON.stringify({ text: "Swiggy charged me twice for one order" }) });
  const id = created.id as string;
  const proposed = await until(
    () => api(`/cases/${id}`),
    (v) => v.thread.some((r: { type: string; status: string }) => r.type === "plan" && r.status === "pending") && !v.case.running,
  );
  const plan = proposed.thread.find((r: { type: string }) => r.type === "plan");
  assert.deepEqual(plan.steps, ["Email Swiggy support", "Confirm the refund"]);
  assert.deepEqual(plan.progress, ["todo", "todo"]);
  assert.match(plan.plan, /## Goal/);
  // The plan's goal is the case's goal, shown on the case card.
  assert.equal(proposed.case.goal, "Refund the duplicate ₹999 charge");

  await api(`/cases/${id}/rows/${plan.id}/plan`, { method: "POST", body: JSON.stringify({ approved: true }) });
  const done = await until(
    () => api(`/cases/${id}`),
    (v) => v.thread.some((r: { type: string }) => r.type === "agent") && !v.case.running,
  );
  const after = done.thread.find((r: { type: string }) => r.type === "plan");
  assert.equal(after.status, "approved");
  assert.deepEqual(after.progress, ["done", "done"]);
  // Not confirmed resolved yet, nothing waiting on the user: the next chase is booked.
  assert.ok(done.case.nextCheckAt && Date.parse(done.case.nextCheckAt) > Date.now() + 3600_000, `next chase booked: ${done.case.nextCheckAt}`);
  // Right after approval the agent got the plan to follow...
  assert.match(JSON.stringify(seen[seen.length - 1]), /approved the plan/);
  // ...and every later run (a check-in or a new message) sees it with each step's progress.
  await api(`/cases/${id}/messages`, { method: "POST", body: JSON.stringify({ text: "Any update?" }) });
  await until(
    () => api(`/cases/${id}`),
    (v) => v.thread.filter((r: { type: string }) => r.type === "agent").length >= 2 && !v.case.running,
  );
  const brief = JSON.stringify(seen[seen.length - 1]);
  assert.match(brief, /Active plan \(approved\): Get a refund for the double charge/);
  assert.match(brief, /1\. \[done\] Email Swiggy support/);
});

test("when the user takes over a step, the plan goes on hold and nothing keeps running", async () => {
  const created = await api("/cases", { method: "POST", body: JSON.stringify({ text: "Refund my ₹999 Pro plan" }) });
  const id = created.id as string;
  const proposed = await until(
    () => api(`/cases/${id}`),
    (v) => v.thread.some((r: { type: string; status: string }) => r.type === "plan" && r.status === "pending") && !v.case.running,
  );
  const plan = proposed.thread.find((r: { type: string }) => r.type === "plan");
  await api(`/cases/${id}/rows/${plan.id}/plan`, { method: "POST", body: JSON.stringify({ approved: true }) });
  const held = await until(
    () => api(`/cases/${id}`),
    (v) => v.thread.some((r: { type: string; held?: string }) => r.type === "plan" && r.held) && v.thread.some((r: { type: string }) => r.type === "agent") && !v.case.running,
  );
  const after = held.thread.find((r: { type: string }) => r.type === "plan");
  assert.equal(after.held, "You're sending the email yourself");
  assert.equal(after.progress[0], "yours");
  assert.equal(held.case.nextCheckAt, undefined, "no check-ins scheduled while on hold");
  const agentRows = held.thread.filter((r: { type: string }) => r.type === "agent").length;
  await new Promise((r) => setTimeout(r, 1500));
  const later = await api(`/cases/${id}`);
  assert.equal(later.thread.filter((r: { type: string }) => r.type === "agent").length, agentRows, "Reco stays quiet");
  assert.equal(later.case.running, false);
});
