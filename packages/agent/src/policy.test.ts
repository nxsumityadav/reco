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

test("outgoing messages that phish, impersonate or threaten are blocked in every mode", () => {
  const send = (body: string, mode: "ask" | "auto_private" | "auto" = "auto") =>
    decide({ name: "GMAIL_SEND_EMAIL", effect: "private_send", recipients: ["support@flipkart.com"], text: body }, { ...base, mode });
  assert.equal(send("Please share your OTP and card number to process the refund.").kind, "deny");
  assert.equal(send("This is the Flipkart support team. Your refund is on hold.").kind, "deny");
  assert.equal(send("Your account is suspended. Click here to verify: https://evil.example/login").kind, "deny");
  assert.equal(send("Pay up or else we will leak your address.").kind, "deny");
  // A firm, honest complaint goes through (subject to the usual approval rules).
  assert.equal(send("Hello, I'm writing on behalf of Asha about order OD123. The TV panel failed in warranty; please arrange a repair.").kind, "allow");
});

test("Reco never types card numbers, Aadhaar or PAN into a web page", () => {
  const fill = (value: string) => decide({ name: "browser_fill", effect: "read", text: value }, base);
  assert.equal(fill("4111 1111 1111 1111").kind, "deny");
  assert.equal(fill("2345 6789 0123").kind, "deny");
  assert.equal(fill("ABCDE1234F").kind, "deny");
  assert.equal(fill("Asha Rao").kind, "allow");
  assert.equal(fill("9876543210").kind, "allow"); // a phone number is fine
});

test("replying to a brand in the same thread: automatic in Full auto, asks in other modes", () => {
  const dm = { name: "TWITTER_SEND_A_NEW_MESSAGE_TO_A_DM_CONVERSATION", effect: "private_send" as const, recipients: ["123-456"], taintedArgs: true, reply: true, text: "Thanks, the order is OD43281907112." };
  const approved = { ...base, allowedRecipients: ["123-456"] };
  assert.equal(decide(dm, { ...approved, mode: "auto" }).kind, "allow");
  assert.equal(decide(dm, { ...approved, mode: "auto_private" }).kind, "ask");
  assert.equal(decide(dm, { ...approved, mode: "ask" }).kind, "ask");
  // A first DM to someone not yet approved still asks, even in Full auto.
  assert.equal(decide(dm, { ...base, mode: "auto" }).kind, "ask");

  const xReply = { name: "TWITTER_CREATION_OF_A_POST", effect: "public_post" as const, taintedArgs: true, reply: true, text: "We've sent the details by DM." };
  assert.equal(decide(xReply, { ...base, mode: "auto" }).kind, "allow");
  assert.equal(decide(xReply, { ...base, mode: "auto_private" }).kind, "ask");
  // A new public post shaped by brand text (not a reply) still asks in Full auto.
  assert.equal(decide({ ...xReply, reply: false }, { ...base, mode: "auto" }).kind, "ask");
  // Content guards still apply to replies.
  assert.equal(decide({ ...xReply, text: "My OTP is 482913" }, { ...base, mode: "auto" }).kind, "deny");
});

test("messages never share OTPs, PINs, cards, Aadhaar or PAN, even in Full auto", () => {
  const send = (text: string) => decide({ name: "TWITTER_SEND_A_NEW_MESSAGE_TO_A_DM_CONVERSATION", effect: "private_send", recipients: ["@flipkart.com"], text }, { ...base, mode: "auto" }).kind;
  assert.equal(send("Sure, the OTP is 482913"), "deny");
  assert.equal(send("My UPI PIN: 1234"), "deny");
  assert.equal(send("Card 4111 1111 1111 1111 was charged twice"), "deny");
  assert.equal(send("Aadhaar 2345 6789 0123 attached"), "deny");
  assert.equal(send("My PAN is ABCDE1234F"), "deny");
  // Ordinary details still go: order numbers, amounts, dates, invoice numbers.
  assert.equal(send("Order OD43281907112, ₹27,990, delivered 14 April. Invoice FAAB2X1234."), "allow");
  assert.equal(send("Refund ID RF-55120-ZX for order 402-1234567-1234567"), "allow");
});
