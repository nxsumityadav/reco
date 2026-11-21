/** Steel sessions must always be released (they bill while open), even when a run goes wrong. */
import assert from "node:assert/strict";
import { test } from "node:test";
import { steelBrowsers } from "./steel";

function fakeSteel() {
  const calls: string[] = [];
  const f = (async (url: string | URL, init?: RequestInit) => {
    calls.push(`${init?.method ?? "GET"} ${String(url).replace("https://api.steel.dev/v1", "")} key=${(init?.headers as Record<string, string>)["steel-api-key"]}`);
    return new Response(JSON.stringify({ id: "sess_1", status: "live" }), { status: 200, headers: { "content-type": "application/json" } });
  }) as typeof fetch;
  return { f, calls };
}

test("no page opened, no Steel session started", async () => {
  const s = fakeSteel();
  const steel = steelBrowsers("k", s.f, "ws://127.0.0.1:9");
  steel.open("c1", () => {});
  await steel.releaseAll();
  assert.deepEqual(s.calls, []);
});

test("a session is released when the run ends, even if connecting to it failed, and only once", async () => {
  const s = fakeSteel();
  const steel = steelBrowsers("k", s.f, "ws://127.0.0.1:9");
  const b = steel.open("c1", () => {});
  await assert.rejects(b.open("https://example.com"));
  await steel.releaseAll();
  await steel.releaseAll();
  assert.deepEqual(s.calls, ["POST /sessions key=k", "POST /sessions/sess_1/release key=k"]);
  assert.deepEqual(steel.sessions(), ["sess_1"]);
});
