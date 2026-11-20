import assert from "node:assert/strict";
import { test } from "node:test";
import { decide, LIMITS, type PolicyContext } from "./policy";

const base: PolicyContext = {
  mode: "auto_private",
  paused: false,
  testingLocks: true,
  allowedRecipients: ["@flipkart.com", "grievance.officer@flipkart.com"],
  allowedDomains: ["flipkart.com", "consumerhelpline.gov.in"],
  sentThisRun: 0,
  sentToday: 0,
  memoryAuto: true,
};

test("reads and drafts always run, even when paused", () => {
  assert.equal(decide({ name: "gmail_search", effect: "read" }, { ...base, paused: true }).kind, "allow");
  assert.equal(decide({ name: "create_artifact", effect: "draft" }, { ...base, paused: true }).kind, "allow");
});

test("pause blocks every side effect", () => {
  for (const effect of ["private_send", "public_post", "form_submit", "memory"] as const) {
    assert.equal(decide({ name: "x", effect, recipients: ["cs@flipkart.com"] }, { ...base, paused: true }).kind, "deny");
  }
});

test("money and account actions always ask, even in full auto", () => {
  assert.equal(decide({ name: "accept_offer", effect: "money" }, { ...base, mode: "auto" }).kind, "ask");
  assert.equal(decide({ name: "login", effect: "account" }, { ...base, mode: "auto" }).kind, "ask");
});

test("emails to approved brand addresses follow the mode", () => {
  const call = { name: "gmail_send", effect: "private_send" as const, recipients: ["cs@flipkart.com"] };
  assert.equal(decide(call, { ...base, mode: "ask" }).kind, "ask");
  assert.equal(decide(call, { ...base, mode: "auto_private" }).kind, "allow");
});

test("a new recipient always asks, even in full auto", () => {
  const call = { name: "gmail_send", effect: "private_send" as const, recipients: ["refunds@flipkart-help.co"] };
  assert.equal(decide(call, { ...base, mode: "auto" }).kind, "ask");
});

test("lookalike domains are not treated as the brand", () => {
  const call = { name: "gmail_send", effect: "private_send" as const, recipients: ["cs@notflipkart.com"] };
  assert.equal(decide(call, base).kind, "ask");
});

test("public posts ask unless full auto", () => {
  assert.equal(decide({ name: "x_post", effect: "public_post" }, base).kind, "ask");
  assert.equal(decide({ name: "x_post", effect: "public_post" }, { ...base, mode: "auto" }).kind, "allow");
});

test("form submits ask during testing even in full auto", () => {
  const call = { name: "browser_submit", effect: "form_submit" as const, url: "https://www.flipkart.com/helpcentre" };
  assert.equal(decide(call, { ...base, mode: "auto" }).kind, "ask");
  assert.equal(decide(call, { ...base, mode: "auto", testingLocks: false }).kind, "allow");
});

test("unapproved sites ask", () => {
  const call = { name: "browser_submit", effect: "form_submit" as const, url: "https://flipkart.com.evil.example/form" };
  assert.equal(decide(call, { ...base, mode: "auto", testingLocks: false }).kind, "ask");
});

test("actions shaped by brand text ask, even in full auto", () => {
  const call = { name: "gmail_send", effect: "private_send" as const, recipients: ["cs@flipkart.com"], taintedArgs: true };
  assert.equal(decide(call, { ...base, mode: "auto" }).kind, "ask");
});

test("memory from untrusted text asks; normal memory follows the toggle", () => {
  assert.equal(decide({ name: "memory_write", effect: "memory", taintedArgs: true }, base).kind, "ask");
  assert.equal(decide({ name: "memory_write", effect: "memory" }, base).kind, "allow");
  assert.equal(decide({ name: "memory_write", effect: "memory" }, { ...base, memoryAuto: false }).kind, "ask");
});

test("rate limits stop runaway sending", () => {
  const call = { name: "gmail_send", effect: "private_send" as const, recipients: ["cs@flipkart.com"] };
  assert.equal(decide(call, { ...base, sentThisRun: LIMITS.sendsPerRun }).kind, "deny");
  assert.equal(decide(call, { ...base, sentToday: LIMITS.sendsPerCasePerDay }).kind, "deny");
});

test("MCP and unclassified tools always ask", () => {
  assert.equal(decide({ name: "mcp_orders_cancel", effect: "external" }, { ...base, mode: "auto" }).kind, "ask");
});

test("choosing never to post publicly blocks posts in every mode", () => {
  for (const mode of ["ask", "auto_private", "auto"] as const) {
    assert.equal(decide({ name: "twitter_post", effect: "public_post" }, { ...base, mode, publicPosts: false }).kind, "deny");
  }
  assert.equal(decide({ name: "twitter_post", effect: "public_post" }, { ...base, mode: "auto", publicPosts: true }).kind, "allow");
});
