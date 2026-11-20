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

test("a bare domain title becomes a link", () => {
  const r = splitSources('Done.\n\nSources:\n1. frostline.in/warranty — "1 year comprehensive warranty"\n2. Re: Warranty claim #4471 — "not covered"');
  assert.equal(r.sources?.[0].url, "https://frostline.in/warranty");
  assert.equal(r.sources?.[1].url, undefined);
});
