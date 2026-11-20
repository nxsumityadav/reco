import assert from "node:assert/strict";
import { test } from "node:test";
import { AIMessage, HumanMessage, SystemMessage, ToolMessage } from "@langchain/core/messages";
import { tool } from "@langchain/core/tools";
import { z } from "zod";
import { ChatOpenCode, findOpenCode, localOpenCode, parseReply, renderPrompt, type OpenCodeClient } from "./opencode";

const caseUpdate = tool(async () => "ok", {
  name: "case_update",
  description: "Name the case",
  schema: z.object({ title: z.string(), brand: z.string() }),
});
const specs = [{ name: "case_update", description: "Name the case", parameters: {} }];

test("the prompt carries instructions, Reco's tools, the conversation and tool results", () => {
  const p = renderPrompt(
    [
      new SystemMessage("You are Reco."),
      new HumanMessage("My TV broke"),
      new AIMessage({ content: "", tool_calls: [{ id: "c1", name: "case_update", args: { title: "TV", brand: "Samsung" }, type: "tool_call" }] }),
      new ToolMessage({ content: "Case renamed", tool_call_id: "c1", name: "case_update" }),
    ],
    specs,
  );
  assert.match(p, /never use bash/);
  assert.match(p, /# Instructions from Reco\nYou are Reco\./);
  assert.match(p, /- case_update: Name the case/);
  assert.match(p, /USER:\nMy TV broke/);
  assert.match(p, /<tool_call>\{"name":"case_update","args":\{"title":"TV","brand":"Samsung"\}\}<\/tool_call>/);
  assert.match(p, /TOOL RESULT \(case_update, id c1\):\nCase renamed/);
});

test("tool calls are parsed from tags, fenced JSON or a bare object; unknown tools stay text", () => {
  const a = parseReply('<tool_call>{"name":"case_update","args":{"title":"TV","brand":"Samsung"}}</tool_call>', specs);
  assert.equal(a.tool_calls?.[0]?.name, "case_update");
  assert.deepEqual(a.tool_calls?.[0]?.args, { title: "TV", brand: "Samsung" });
  assert.equal(a.content, "");

  const b = parseReply('```json\n{"tool":"case_update","args":{"title":"x","brand":"y"}}\n```', specs);
  assert.equal(b.tool_calls?.length, 1);

  const c = parseReply('<tool_call>{"name":"bash","args":{"cmd":"rm -rf ~"}}</tool_call>', specs);
  assert.equal(c.tool_calls?.length, 0, "OpenCode's own tools are never passed through");

  const d = parseReply("I've written to Flipkart.", specs);
  assert.equal(d.content, "I've written to Flipkart.");
  assert.equal(d.tool_calls?.length, 0);
});

test("tool calls closed with DeepSeek DSML tags still parse, and the markup never shows", () => {
  const specs2 = [{ name: "ask_user", parameters: {} }];
  const leaked =
    '<tool_call>{"name":"ask_user","args":{"question":"What\'s the problem?","why":"I need to know.","options":["Warranty claim","Refund not received"]}}</｜DSML｜parameter>\n</｜DSML｜invoke>\n</｜DSML｜calls>';
  const a = parseReply(leaked, specs2);
  assert.equal(a.tool_calls?.length, 1);
  assert.equal(a.tool_calls?.[0]?.name, "ask_user");
  assert.deepEqual(a.tool_calls?.[0]?.args.options, ["Warranty claim", "Refund not received"]);
  assert.equal(a.content, "");

  const dsml =
    '<｜DSML｜function_calls>\n<｜DSML｜invoke name="ask_user">\n<｜DSML｜parameter name="question" string="true">Which brand?</｜DSML｜parameter>\n<｜DSML｜parameter name="options" string="false">["Flipkart","Amazon"]</｜DSML｜parameter>\n</｜DSML｜invoke>\n</｜DSML｜function_calls>';
  const b = parseReply(dsml, specs2);
  assert.equal(b.tool_calls?.[0]?.name, "ask_user");
  assert.deepEqual(b.tool_calls?.[0]?.args, { question: "Which brand?", options: ["Flipkart", "Amazon"] });

  const c = parseReply("Done. I wrote to Flipkart.</｜DSML｜calls>", specs2);
  assert.equal(c.content, "Done. I wrote to Flipkart.");
});

test("ChatOpenCode works as a tool-calling chat model", async () => {
  const prompts: string[] = [];
  const client: OpenCodeClient = {
    generate: async (prompt) => {
      prompts.push(prompt);
      return '<tool_call>{"name":"case_update","args":{"title":"Samsung TV","brand":"Flipkart"}}</tool_call>';
    },
  };
  const model = new ChatOpenCode(client, "big-pickle").bindTools([caseUpdate]);
  const reply = await model.invoke([new SystemMessage("You are Reco."), new HumanMessage("TV from Flipkart has lines")]);
  assert.equal(reply.tool_calls?.[0]?.name, "case_update");
  assert.match(prompts[0], /"title":\{"type":"string"\}/, "the real JSON Schema is in the prompt");
});

// Uses the real OpenCode install and its free model. Run with: RECO_LIVE_OPENCODE=1 pnpm test
test("live: the installed OpenCode answers with a Reco tool call, no API key", { skip: !process.env.RECO_LIVE_OPENCODE || !findOpenCode() }, async () => {
  const model = new ChatOpenCode(localOpenCode(), process.env.RECO_OPENCODE_MODEL ?? "big-pickle").bindTools([caseUpdate]);
  const reply = await model.invoke([
    new SystemMessage("You are Reco. First, name the case with case_update."),
    new HumanMessage("My Samsung TV from Flipkart has lines on the screen"),
  ]);
  assert.equal(reply.tool_calls?.[0]?.name, "case_update", `got: ${JSON.stringify(reply.content).slice(0, 300)}`);
});
