// The mail watcher: a brand's new email wakes its case at once, without the AI and without asking.
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import { Runner } from "./runs";
import { Store } from "./store";

const dir = mkdtempSync(join(tmpdir(), "reco-mail-"));
after(() => rmSync(dir, { recursive: true, force: true }));

test("a brand's new email wakes its case; old or unrelated mail doesn't", async () => {
  const store = new Store(dir);
  store.saveSettings({ onboarded: true });
  const base = { kind: "Refund" as const, stage: 0, allowedRecipients: ["cs@flipkart.com"], createdAt: "", updatedAt: "" };
  store.saveCase({ id: "case-flipkart", title: "Flipkart refund", brand: "Flipkart", status: "waiting", allowedDomains: ["flipkart.com"], ...base });
  store.saveCase({ id: "case-done", title: "Old case", brand: "Myntra", status: "resolved", allowedDomains: ["myntra.com"], ...base, allowedRecipients: [] });
  store.push("case-flipkart", { type: "agent", text: "I've emailed Flipkart." });

  const now = Date.now();
  const inbox = [
    { messageId: "m1", threadId: "t1", sender: "Flipkart Support <cs@flipkart.com>", subject: "Please share the invoice", messageTimestamp: String(now) },
    { messageId: "m2", threadId: "t2", sender: "Flipkart <noreply@mail.flipkart.com>", subject: "Old thread", messageTimestamp: String(now - 7 * 86400_000) },
    { messageId: "m3", threadId: "t3", sender: "Someone <x@example.com>", subject: "Hello", messageTimestamp: String(now) },
  ];
  const queries: string[] = [];
  const runs: { caseId: string; message: string }[] = [];
  const runner = new Runner(store, { models: [], services: {}, vault: {} }, () => {});
  const r = runner as unknown as Record<string, unknown>;
  r.composioClient = async () => ({
    tools: {
      execute: async (slug: string, body: { arguments: { query: string } }) => {
        assert.equal(slug, "GMAIL_FETCH_EMAILS");
        queries.push(body.arguments.query);
        return { successful: true, data: { messages: inbox } };
      },
    },
  });
  r.run = async (caseId: string, input: { message: string }) => void runs.push({ caseId, message: input.message });

  await runner.watchMail();
  assert.match(queries[0], /from:flipkart\.com/);
  assert.doesNotMatch(queries[0], /myntra/, "resolved cases aren't watched");
  assert.equal(runs.length, 1, "only the new brand email wakes the case");
  assert.equal(runs[0].caseId, "case-flipkart");
  assert.match(runs[0].message, /Please share the invoice[\s\S]*GMAIL_REPLY_TO_THREAD/);
  assert.ok(store.thread("case-flipkart").some((t) => t.type === "notice" && /New email from Flipkart Support/.test(t.text)));

  // Seen once, never again; and no check more often than every few minutes.
  r.mailCheckedAt = 0;
  await runner.watchMail();
  assert.equal(runs.length, 1, "the same email doesn't wake it twice");
  await runner.watchMail();
  assert.equal(queries.length, 2, "the watcher waits between checks");
});
