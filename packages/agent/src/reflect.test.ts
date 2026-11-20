import assert from "node:assert/strict";
import { test } from "node:test";
import { indexWith, mergeFacts, parseUpdates } from "./reflect";

test("only safe memory paths and plain facts survive", () => {
  const u = parseUpdates(`Here you go: {"updates":[
    {"path":"brands/flipkart.md","facts":["Grievance officer replied within 24 hours"]},
    {"path":"../../etc/passwd","facts":["x"]},
    {"path":"preferences.md","facts":["Card number is 4111111111111111","Prefers replacement over refund"]},
    {"path":"notes.md","facts":["random"]}
  ]}`);
  assert.deepEqual(u, [
    { path: "brands/flipkart.md", facts: ["Grievance officer replied within 24 hours"] },
    { path: "preferences.md", facts: ["Prefers replacement over refund"] },
  ]);
  assert.deepEqual(parseUpdates("not json"), []);
});

test("facts merge as bullets without duplicates; new files get a heading", () => {
  assert.equal(mergeFacts(undefined, "brands/flipkart.md", ["Replies in 2 days"]), "# Flipkart\n\n- Replies in 2 days\n");
  const doc = "# Preferences\n\n- Firm and polite";
  assert.equal(mergeFacts(doc, "preferences.md", ["Firm and polite"]), null);
  assert.equal(mergeFacts(doc, "preferences.md", ["Never post photos"]), "# Preferences\n\n- Firm and polite\n- Never post photos\n");
});

test("the index links every memory file once", () => {
  const idx = "# Memory\n\n- [Preferences](preferences.md)\n";
  assert.equal(indexWith(idx, ["preferences.md"]), null);
  assert.equal(indexWith(idx, ["brands/flipkart.md"]), "# Memory\n\n- [Preferences](preferences.md)\n- [Flipkart](brands/flipkart.md)\n");
});
