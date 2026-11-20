import assert from "node:assert/strict";
import { test } from "node:test";
import { AIMessage, HumanMessage, ToolMessage } from "@langchain/core/messages";
import { lean, pickMemory } from "./context";
import { canVerify, legalSourceOf } from "./legal";
import { costInr, dailyAllowanceInr, tokensForInr } from "./pricing";

test("old tool output is trimmed, recent output and other messages are not", () => {
  const big = "x".repeat(5000);
  const ms = [
    new HumanMessage("hi"),
    new AIMessage({ content: "", tool_calls: [{ id: "a", name: "web_search", args: {} }] }),
    new ToolMessage({ tool_call_id: "a", content: big }),
    ...Array.from({ length: 6 }, (_, i) => new HumanMessage(`m${i}`)),
  ];
  const out = lean(ms);
  assert.ok((out[2].content as string).length < 1700);
  assert.equal((out[2] as ToolMessage).tool_call_id, "a");
  assert.equal(out[0], ms[0]);
});

test("memory loads whole when small, and only what fits the case when large", () => {
  const small = [{ path: "MEMORY.md", content: "# Memory" }, { path: "brands/flipkart.md", content: "slow refunds" }];
  assert.match(pickMemory(small as never, ["Flipkart"]).files, /flipkart/);
  const large = [
    { path: "MEMORY.md", content: "# Memory" },
    { path: "user.md", content: "Lives in Pune" },
    { path: "brands/flipkart.md", content: "f".repeat(4000) },
    { path: "brands/croma.md", content: "c".repeat(4000) },
  ];
  const m = pickMemory(large as never, ["Croma TV"]);
  assert.match(m.files, /croma/);
  assert.match(m.files, /user\.md/);
  assert.doesNotMatch(m.files, /flipkart/);
  assert.deepEqual(m.more, ["brands/flipkart.md"]);
});

test("court copies and full-text databases verify, news sites don't", () => {
  assert.ok(canVerify("https://main.sci.gov.in/judgment.pdf"));
  assert.ok(canVerify("https://indiankanoon.org/doc/123/"));
  assert.ok(canVerify("https://delhihighcourt.nic.in/x"));
  assert.ok(canVerify("https://nclt.gov.in/order"));
  assert.ok(!canVerify("https://www.livelaw.in/news"));
  assert.ok(!canVerify("https://example.com/case"));
  assert.equal(legalSourceOf("https://www.advocatekhoj.com/a").kind, "fulltext");
});

test("₹100 a month buys about 180-200k tokens a day on the flash models", () => {
  const day = dailyAllowanceInr(100);
  assert.equal(day, 3.33);
  const t = tokensForInr("glm5.3-flash", day);
  assert.ok(t > 170_000 && t < 210_000, String(t));
  assert.equal(costInr("unknown-model", { input: 1e6, output: 1e6 }), 0);
  assert.ok(Math.abs(costInr("gemma4", { input: 1e6, output: 0 }) - 35) < 1e-9);
});
