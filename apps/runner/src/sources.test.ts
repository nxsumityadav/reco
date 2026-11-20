import assert from "node:assert/strict";
import { test } from "node:test";
import { splitSources } from "./sources";

test("source lines keep quotes inside the excerpt", () => {
  const r = splitSources(
    'You are Sumit, from Bagaha, Bihar, India [1].\n\nSources:\n1. profile.md — "Name: Sumit (use "Sumit" when addressing them)"\n2. https://www.flipkart.com/pages/returnpolicy — "Refunds are processed within 7 days."',
  );
  assert.equal(r.text, "You are Sumit, from Bagaha, Bihar, India [1].");
  assert.deepEqual(r.sources?.[0], { title: "profile.md", url: undefined, excerpt: 'Name: Sumit (use "Sumit" when addressing them)' });
  assert.equal(r.sources?.[1]?.url, "https://www.flipkart.com/pages/returnpolicy");
  assert.equal(r.sources?.[1]?.excerpt, "Refunds are processed within 7 days.");
});

test("a source without a quote is just a title", () => {
  const r = splitSources("Done [1].\n\nSources:\n1. invoice.txt");
  assert.deepEqual(r.sources, [{ title: "invoice.txt", url: undefined, excerpt: undefined }]);
});
