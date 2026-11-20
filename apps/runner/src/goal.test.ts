import assert from "node:assert/strict";
import { test } from "node:test";
import { goalOf } from "./runs";

test("the goal is read from the plans Reco writes", () => {
  assert.equal(goalOf("## Goal\nRefund the duplicate ₹999 charge.\n\n## Approach\n1. Email support."), "Refund the duplicate ₹999 charge");
  assert.equal(goalOf("**Goal:** Technician visit this week [1]\n\n**Approach**"), "Technician visit this week");
  assert.equal(goalOf("### Goal\n- Replacement TV, or a full refund of ₹27,990\n"), "Replacement TV, or a full refund of ₹27,990");
  assert.equal(goalOf("Goal: Cancel the gym membership and stop the ₹1,500 auto-debit"), "Cancel the gym membership and stop the ₹1,500 auto-debit");
  assert.equal(goalOf("## Approach\nEmail support."), undefined);
  const long = goalOf(`## Goal\n${"Get Samsung to replace the panel under warranty and cover the visit charge ".repeat(3)}`)!;
  assert.ok(long.length <= 80 && long.endsWith("…"));
});
