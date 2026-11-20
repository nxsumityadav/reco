import assert from "node:assert/strict";
import { test } from "node:test";
import { COMPOSIO_ACTIONS, loadEach, recipientsOf } from "./tools";

test("one unknown action name doesn't take the others down", async () => {
  const known = new Set(["GMAIL_SEND_EMAIL", "TWITTER_CREATION_OF_A_POST"]);
  const get = async (slugs: string[]) => {
    const bad = slugs.find((s) => !known.has(s));
    if (bad) throw new Error(`Tool ${bad} not found`);
    return slugs;
  };
  assert.deepEqual(await loadEach(["GMAIL_SEND_EMAIL", "TWITTER_RETIRED_ACTION", "TWITTER_CREATION_OF_A_POST"], get), ["GMAIL_SEND_EMAIL", "TWITTER_CREATION_OF_A_POST"]);
});

test("every send names its recipient, every reply names its thread", () => {
  for (const [slug, spec] of Object.entries(COMPOSIO_ACTIONS)) {
    if (spec.effect === "private_send") assert.ok(spec.to, `${slug} must say who it goes to`);
  }
  assert.deepEqual(recipientsOf("TWITTER_SEND_A_NEW_MESSAGE_TO_A_USER", { participant_id: "98765", text: "hi" }), ["98765"]);
  assert.deepEqual(recipientsOf("REDDIT_SEND_PRIVATE_MESSAGE", { recipient: "flipkart_support", subject: "x", text: "y" }), ["flipkart_support"]);
  assert.deepEqual(recipientsOf("GMAIL_SEND_EMAIL", { recipient_email: "cs@flipkart.com", cc: ["go@flipkart.com"] }), ["cs@flipkart.com", "go@flipkart.com"]);
  assert.equal(COMPOSIO_ACTIONS.TWITTER_CREATION_OF_A_POST.reply, "reply_in_reply_to_tweet_id");
  assert.equal(COMPOSIO_ACTIONS.REDDIT_POST_REDDIT_COMMENT.reply, "thing_id");
});
