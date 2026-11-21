// A case's Steel browser: one per case across runs, released once Reco is done (it bills while open).
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import { Runner } from "./runs";
import { Store } from "./store";

const dir = mkdtempSync(join(tmpdir(), "reco-steel-"));
after(() => rmSync(dir, { recursive: true, force: true }));

test("a case reuses its cloud browser and releases it when idle", async () => {
  const store = new Store(dir);
  store.saveSettings({ onboarded: true });
  const base = { kind: "Refund" as const, stage: 0, allowedRecipients: [], allowedDomains: [], createdAt: "", updatedAt: "" };
  store.saveCase({ id: "k1", title: "Fill a form", brand: "Hatchet", status: "working", ...base });

  const runner = new Runner(store, { models: [], services: {}, vault: {} }, () => {});
  const r = runner as unknown as Record<string, any>;
  let started = 0;
  const released: string[] = [];
  r.steelSession = async () => {
    started++;
    return { id: `s${started}`, websocketUrl: "wss://example.invalid", debugUrl: `https://api.steel.dev/v1/sessions/s${started}/player/x`, recKey: "k" };
  };
  r.releaseSteel = async (id: string) => void released.push(id);
  const stubClose = () => {
    const e = r.steel.get("k1");
    if (e) e.browser.close = async () => {};
  };

  // Two runs, one browser and one card.
  const a = await r.steelFor("k1");
  stubClose();
  const b = await r.steelFor("k1");
  assert.equal(started, 1, "the second run reuses the browser");
  assert.equal(typeof a.open, "function");
  assert.equal(typeof b.shot, "function");
  await b.close(); // a run ending doesn't end the browser
  assert.equal(released.length, 0);
  const cards = () => store.thread("k1").filter((t) => t.type === "browser");
  assert.equal(cards().length, 1);
  assert.equal((cards()[0] as { status: string }).status, "live");

  // While Reco waits on the person (their turn, an approval to submit), the page stays as it is.
  const entry = r.steel.get("k1");
  entry.lastUsed = Date.now() - 2 * 60_000;
  const turn = store.push("k1", { type: "handoff", reason: "Enter the OTP", status: "pending" });
  await r.maybeEndSteel("k1");
  assert.equal(released.length, 0, "kept for the person's turn");
  store.updateRow("k1", turn.id, { status: "done" } as never);
  const ask = store.push("k1", { type: "approval", status: "pending", tool: "browser_submit", args: {}, channel: "browser", reason: "Submit the form" } as never);
  await r.maybeEndSteel("k1");
  assert.equal(released.length, 0, "kept while an approval is pending");
  entry.lastUsed = Date.now() - 11 * 60_000;
  await r.maybeEndSteel("k1");
  assert.deepEqual(released, ["s1"], "but not forever: released after 10 idle minutes");
  store.updateRow("k1", ask.id, { status: "approved" } as never);
  released.length = 0;
  started = 0;
  await r.steelFor("k1");
  stubClose();
  assert.equal(started, 1, "a fresh browser for the next step");
  r.steel.get("k1").lastUsed = Date.now() - 2 * 60_000;

  // While the case is still running, a short pause doesn't end it.
  r.running.add("k1");
  await r.maybeEndSteel("k1");
  assert.equal(released.length, 0, "kept while Reco is still thinking");
  r.running.delete("k1");

  // Done: idle for a minute, not running, nothing pending → released, card closed.
  await r.maybeEndSteel("k1");
  assert.deepEqual(released, ["s1"]);
  assert.ok(cards().every((c) => (c as { status: string }).status === "done"));
  assert.ok(cards().every((c) => (c as { live?: string }).live === undefined));

  // The next run starts a fresh one.
  await r.steelFor("k1");
  stubClose();
  assert.equal(started, 2);
  // Deleting the case releases its browser without touching the deleted thread.
  store.deleteCase("k1");
  await r.maybeEndSteel("k1");
  assert.deepEqual(released, ["s1", "s2"]);
  assert.equal(r.steel.size, 0);
  assert.deepEqual(JSON.parse(readFileSync(join(dir, "steel-open.json"), "utf8")), []);
});

test("browsers left open by an earlier Reco are released when Reco Cloud connects", async () => {
  const d = mkdtempSync(join(tmpdir(), "reco-steel-orphan-"));
  try {
    const store = new Store(d);
    store.saveSettings({ onboarded: true });
    store.saveCase({ id: "k2", title: "x", brand: "y", status: "waiting", kind: "Refund", stage: 0, allowedRecipients: [], allowedDomains: [], createdAt: "", updatedAt: "" });
    const row = store.push("k2", { type: "browser", site: "hatchet.run", status: "live", steps: [] });
    store.updateRow("k2", row.id, { live: "https://api.steel.dev/v1/sessions/old/player/x", steel: { id: "old", key: "k" } } as never);
    // A session whose case was deleted before Reco restarted: only the list on disk knows it.
    writeFileSync(join(d, "steel-open.json"), JSON.stringify(["gone"]));
    const runner = new Runner(store, { models: [], services: {}, vault: {} }, () => {});
    const released: string[] = [];
    (runner as unknown as Record<string, unknown>).releaseSteel = async (id: string) => void released.push(id);
    runner.setCloud({ url: "https://x.supabase.co/functions/v1/reco-cloud/v1", token: "t" });
    await new Promise((r) => setTimeout(r, 20));
    assert.deepEqual(released.sort(), ["gone", "old"]);
    assert.deepEqual(JSON.parse(readFileSync(join(d, "steel-open.json"), "utf8")), []);
    assert.equal((store.thread("k2")[0] as { status: string }).status, "done");
  } finally {
    rmSync(d, { recursive: true, force: true });
  }
});
