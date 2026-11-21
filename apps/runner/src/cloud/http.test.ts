/** The HTTP wrapper Vercel uses: auth, claim → dispatch, and a failed dispatch letting go of the lease. */
import assert from "node:assert/strict";
import { test } from "node:test";
import type { CaseRow } from "../store";
import { FakeCloud } from "./fake-db";
import { handleCase, handleTick, type HttpDeps } from "./http";
import type { Claim } from "./worker";

const USER = "12345678-1234-1234-1234-123456789012";
const SECRET = "s".repeat(64);

async function seeded() {
  const cloud = new FakeCloud();
  const mac = cloud.db(USER);
  await mac.heartbeat({ settings: { modelsMode: "cloud", mode: "ask" }, brands: null, vaultFields: [] });
  cloud.accounts.get(USER)!.macSeenAt = new Date(Date.now() - 3600_000).toISOString();
  const now = new Date().toISOString();
  const data: CaseRow = { id: "c1", title: "Refund", brand: "Myntra", kind: "Refund", status: "waiting", stage: 0, allowedRecipients: [], allowedDomains: [], createdAt: now, updatedAt: now, nextCheckAt: new Date(Date.now() - 60_000).toISOString() };
  await mac.push({ id: "c1", baseRev: null, data, rows: [], files: [], audit: [] });
  return cloud;
}

function deps(cloud: FakeCloud, over: Partial<HttpDeps> = {}): HttpDeps & { started: Claim[]; deferred: Promise<unknown>[] } {
  const started: Claim[] = [];
  const deferred: Promise<unknown>[] = [];
  return {
    secret: SECRET,
    worker: () => cloud.worker(),
    // A model that can't be reached: the run still finishes, with a note on the case.
    run: () => ({ keys: { cloudUrl: "http://127.0.0.1:9/v1", runnerSecret: SECRET }, browser: null, timeoutMs: 60_000 }),
    dispatch: async (c) => void started.push(c),
    defer: (p) => void deferred.push(p),
    started,
    deferred,
    ...over,
  };
}

const post = (path: string, body: unknown, secret?: string) =>
  new Request(`https://reco.example${path}`, { method: "POST", headers: { "content-type": "application/json", ...(secret ? { authorization: `Bearer ${secret}` } : {}) }, body: JSON.stringify(body) });

test("tick and case refuse callers without the runner secret", async () => {
  const cloud = await seeded();
  const d = deps(cloud);
  assert.equal((await handleTick(post("/api/tick", {}), d)).status, 401);
  assert.equal((await handleTick(post("/api/tick", {}, "x".repeat(64)), d)).status, 401);
  assert.equal((await handleCase(post("/api/case", {}), d)).status, 401);
  assert.equal((await handleTick(post("/api/tick", {}, "short"), { ...d, secret: "short" })).status, 401, "a weak secret is never accepted");
  assert.equal(cloud.runs.length, 0);
});

test("tick claims the due case and starts one run for it; the run finishes and lets go of the lease", async () => {
  const cloud = await seeded();
  const d = deps(cloud);
  const res = await handleTick(post("/api/tick", {}, SECRET), d);
  assert.deepEqual(await res.json(), { candidates: 1, claimed: 1, started: 1, sessions: 0 });
  assert.equal(d.started[0].caseId, "c1");
  assert.ok(cloud.get(USER, "c1")!.leaseRun);

  const r = await handleCase(post("/api/case", d.started[0], SECRET), d);
  assert.equal(r.status, 202);
  await Promise.all(d.deferred);
  assert.equal(cloud.get(USER, "c1")!.leaseRun, null);
  assert.ok(cloud.runs[0].outcome);
});

test("a run that couldn't be started lets go of its lease for the next tick", async () => {
  const cloud = await seeded();
  const d = deps(cloud, { dispatch: async () => Promise.reject(new Error("host down")) });
  const res = await handleTick(post("/api/tick", {}, SECRET), d);
  assert.deepEqual(await res.json(), { candidates: 1, claimed: 1, started: 0, sessions: 0 });
  assert.equal(cloud.get(USER, "c1")!.leaseRun, null);
  assert.equal(cloud.runs[0].outcome, "failed");
});

test("case rejects a malformed claim", async () => {
  const cloud = await seeded();
  assert.equal((await handleCase(post("/api/case", { caseId: "c1" }, SECRET), deps(cloud))).status, 400);
});

test("tick also starts a session for a person whose Mac is off and whose cases watch brand mail", async () => {
  const cloud = await seeded();
  const data = { ...cloud.get(USER, "c1")!.data, allowedDomains: ["myntra.com"], nextCheckAt: new Date(Date.now() + 86_400_000).toISOString() };
  cloud.get(USER, "c1")!.data = data;
  const sessions: string[] = [];
  const res = await handleTick(post("/api/tick", {}, SECRET), deps(cloud, { dispatchSession: async (u) => void sessions.push(u) }));
  assert.deepEqual(await res.json(), { candidates: 0, claimed: 0, started: 0, sessions: 1 });
  assert.deepEqual(sessions, [USER]);
});
