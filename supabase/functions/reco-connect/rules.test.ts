// Run: npx tsx --test supabase/functions/reco-connect/rules.test.ts
import assert from "node:assert/strict";
import { test } from "node:test";
import { accountIdOf, allowed, fileKey, pinBody, pinList, pinQuery } from "./rules.ts";

const ME = "11111111-1111-1111-1111-111111111111";

test("only the Composio calls Reco needs get through", () => {
  assert.ok(allowed("GET", "/api/v3/tools"));
  assert.ok(allowed("POST", "/api/v3/tools/execute/GMAIL_SEND_EMAIL"));
  assert.ok(allowed("GET", "/api/v3/connected_accounts"));
  assert.ok(allowed("DELETE", "/api/v3/connected_accounts/ca_abc123"));
  assert.ok(!allowed("POST", "/api/v3/auth_configs"), "nobody changes Reco's Composio setup");
  assert.ok(!allowed("DELETE", "/api/v3/auth_configs/ac_1"));
  assert.ok(!allowed("GET", "/api/v3/projects"));
  assert.ok(!allowed("POST", "/api/v3/tools/execute/../../admin"));
  // The SDK's newer paths (/api/v3.1/…) are the same endpoints.
  assert.ok(allowed("GET", "/api/v3.1/toolkits/gmail"));
  assert.ok(allowed("POST", "/api/v3.1/connected_accounts/link"));
  assert.ok(allowed("POST", "/api/v3.1/tools/execute/GMAIL_SEND_EMAIL"));
  assert.ok(!allowed("POST", "/api/v3.1/auth_configs"));
});

test("every call acts as the signed-in person, whatever the app sent", () => {
  const exec = pinBody("/api/v3/tools/execute/GMAIL_SEND_EMAIL", { user_id: "someone-else", connected_account_id: "ca_theirs", arguments: { body: "hi" } }, ME) as Record<string, unknown>;
  assert.equal(exec.user_id, ME);
  assert.equal(exec.connected_account_id, undefined, "can't aim at another person's account");
  assert.deepEqual(exec.arguments, { body: "hi" });

  const link = pinBody("/api/v3/connected_accounts/link", { auth_config_id: "ac_1", user_id: "x", connection: { user_id: "x" } }, ME) as Record<string, unknown>;
  assert.equal(link.user_id, ME);
  assert.equal((link.connection as Record<string, unknown>).user_id, ME);

  const q = pinList("/api/v3/connected_accounts", pinQuery(new URLSearchParams("user_ids=attacker&limit=5"), ME), ME);
  assert.equal(q.get("user_ids"), ME);
  assert.equal(q.get("limit"), "5");
  assert.equal(accountIdOf("/api/v3/connected_accounts/ca_123"), "ca_123");
  assert.equal(accountIdOf("/api/v3.1/connected_accounts/ca_123"), "ca_123");
  const exec31 = pinBody("/api/v3.1/tools/execute/GMAIL_SEND_EMAIL", { user_id: "x", connected_account_id: "ca_x" }, ME) as Record<string, unknown>;
  assert.equal(exec31.user_id, ME);
  assert.equal(exec31.connected_account_id, undefined);
  assert.equal(accountIdOf("/api/v3/connected_accounts"), null);
  // Starting a sign-in isn't about an existing account (this was a 404 in production).
  assert.equal(accountIdOf("/api/v3.1/connected_accounts/link"), null);
  assert.equal(accountIdOf("/api/v3/connected_accounts/link"), null);
});

test("files stay inside the person's own folder", () => {
  assert.equal(fileKey(ME, "cases/k1/ab-invoice.pdf"), `users/${ME}/cases/k1/ab-invoice.pdf`);
  assert.equal(fileKey(ME, "/cases/x.png"), `users/${ME}/cases/x.png`);
  for (const bad of ["../other/x", "cases/../../x", "", "a/./b", "a\\b"]) assert.equal(fileKey(ME, bad), null, bad);
});
