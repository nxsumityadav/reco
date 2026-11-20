/**
 * OpenCode on this Mac, as a model. No API key: Reco talks to the user's own OpenCode install
 * through its local server, the way other apps embed OpenCode.
 *
 * Safety: OpenCode is an agent with its own tools (shell, file edits). Every Reco session is
 * created in an empty folder with every OpenCode permission set to "ask", and Reco rejects every
 * request, so none of OpenCode's tools can run. Reco's own tools are described in the prompt;
 * the model answers with <tool_call> JSON, which goes through Reco's guarded tool node like any
 * other model's tool calls. Sessions are deleted after each reply.
 */
import { execFile } from "node:child_process";
import { existsSync, mkdirSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import type { BaseLanguageModelInput } from "@langchain/core/language_models/base";
import { BaseChatModel, type BindToolsInput } from "@langchain/core/language_models/chat_models";
import { AIMessage, type AIMessageChunk, type BaseMessage } from "@langchain/core/messages";
import type { ChatResult } from "@langchain/core/outputs";
import type { Runnable } from "@langchain/core/runnables";
import { convertToOpenAITool } from "@langchain/core/utils/function_calling";

const run = promisify(execFile);

export interface ToolSpec {
  name: string;
  description?: string;
  parameters?: unknown;
}

/** Sends one prompt, returns the reply text. Swappable in tests. */
export interface OpenCodeClient {
  generate(prompt: string, model: string): Promise<string>;
}

export function findOpenCode(): string | null {
  const home = homedir();
  const candidates = [
    process.env.RECO_OPENCODE_BIN,
    join(home, ".opencode/bin/opencode"),
    join(home, ".local/bin/opencode"),
    join(home, ".bun/bin/opencode"),
    "/opt/homebrew/bin/opencode",
    "/usr/local/bin/opencode",
  ];
  return candidates.find((p): p is string => !!p && existsSync(p)) ?? null;
}

/** The real client: drives the user's OpenCode background server through `opencode api`. */
export function localOpenCode(bin = findOpenCode(), opts: { timeoutMs?: number } = {}): OpenCodeClient {
  const sandbox = join(tmpdir(), "reco-opencode");
  mkdirSync(sandbox, { recursive: true });
  const timeoutMs = opts.timeoutMs ?? 180_000;

  async function api<T>(method: string, path: string, body?: unknown): Promise<T> {
    if (!bin) throw new Error("OpenCode isn't installed on this Mac. Install it from opencode.ai, or add another model.");
    const args = ["api", method, path, ...(body === undefined ? [] : ["-d", JSON.stringify(body)])];
    let out: string;
    try {
      out = (await run(bin, args, { cwd: sandbox, timeout: 60_000, maxBuffer: 32 * 1024 * 1024 })).stdout;
    } catch (e) {
      const err = e as { stdout?: string; message: string };
      out = err.stdout ?? "";
      if (!out.trim()) throw new Error(`OpenCode didn't respond: ${err.message.split("\n")[0]}`);
    }
    // One JSON document, sometimes followed by an HTTP status line. Drop stray control characters.
    const json = out.split("\n")[0].replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, "");
    const parsed = JSON.parse(json) as T & { _tag?: string; message?: string };
    if (parsed && typeof parsed === "object" && parsed._tag && parsed.message) throw new Error(parsed.message);
    return parsed;
  }

  type Part = { type: string; text?: string };
  type Msg = { id: string; type: string; outcome?: string; error?: { message?: string }; content?: Part[] };

  return {
    async generate(prompt, model) {
      const { data: session } = await api<{ data: { id: string } }>("POST", "/api/session", {
        title: "Reco",
        model: { providerID: "opencode", id: model },
        location: { directory: sandbox },
        permissions: [{ action: "*", resource: "*", effect: "ask" }],
      });
      const sid = session.id;
      try {
        const { data: sent } = await api<{ data: { id: string } }>("POST", `/api/session/${sid}/prompt`, { text: prompt });
        const t0 = Date.now();
        for (;;) {
          await new Promise((r) => setTimeout(r, 600));
          // Refuse anything OpenCode itself wants to do: Reco's tools are the only ones that run.
          const perms = await api<{ data: { id: string }[] }>("GET", `/api/session/${sid}/permission`).catch(() => ({ data: [] }));
          for (const p of perms.data) {
            await api("POST", `/api/session/${sid}/permission/${p.id}/reply`, { decision: "reject", message: "Not allowed. Answer in text only." }).catch(() => {});
          }
          const { data: msgs } = await api<{ data: Msg[] }>("GET", `/api/session/${sid}/message`);
          // Newest first. Everything before our prompt belongs to this reply.
          const mine = msgs.slice(0, Math.max(0, msgs.findIndex((m) => m.id === sent.id)));
          const idle = mine.find((m) => m.type === "idle");
          if (idle) {
            if (idle.outcome !== "succeeded") throw new Error(friendly(idle.error?.message));
            return mine
              .filter((m) => m.type === "assistant")
              .reverse()
              .flatMap((m) => (m.content ?? []).filter((p) => p.type === "text").map((p) => p.text ?? ""))
              .join("\n")
              .trim();
          }
          if (Date.now() - t0 > timeoutMs) {
            await api("POST", `/api/session/${sid}/interrupt`).catch(() => {});
            throw new Error("OpenCode took too long to reply.");
          }
        }
      } finally {
        await api("DELETE", `/api/session/${sid}`).catch(() => {});
      }
    },
  };
}

function friendly(msg = "OpenCode couldn't answer.") {
  if (/free usage limit/i.test(msg)) return "OpenCode's free limit is used up for today. Try again later, or add another model in Settings → Models.";
  return msg;
}

function text(m: BaseMessage): string {
  if (typeof m.content === "string") return m.content;
  return m.content.map((p) => (typeof p === "string" ? p : "text" in p ? String(p.text) : "")).join("");
}

/** Everything the model needs in one prompt: instructions, Reco's tools, and the conversation. */
export function renderPrompt(messages: BaseMessage[], tools: ToolSpec[]): string {
  const out: string[] = [
    "You are the reasoning engine inside Reco, a separate app. You have NO tools of your own here: never use bash, read, edit, write, webfetch or any built-in tool. Work only from the text below.",
  ];
  const system = messages.filter((m) => m.getType() === "system").map(text).join("\n\n");
  if (system) out.push(`# Instructions from Reco\n${system}`);
  if (tools.length) {
    out.push(
      "# Reco's tools\nYou can ask Reco to run these. Reco runs them and sends the result back to you.\n" +
        tools.map((t) => `- ${t.name}: ${t.description ?? ""}\n  parameters (JSON Schema): ${JSON.stringify(t.parameters ?? {})}`).join("\n"),
    );
  }
  const convo = messages
    .filter((m) => m.getType() !== "system")
    .map((m) => {
      const type = m.getType();
      if (type === "human") return `USER:\n${text(m)}`;
      if (type === "tool") {
        const t = m as BaseMessage & { name?: string; tool_call_id?: string };
        return `TOOL RESULT (${t.name ?? "tool"}, id ${t.tool_call_id ?? "?"}):\n${text(m)}`;
      }
      const ai = m as AIMessage;
      const calls = (ai.tool_calls ?? []).map((c) => `<tool_call>${JSON.stringify({ name: c.name, args: c.args })}</tool_call>`).join("\n");
      return `RECO (you):\n${[text(m), calls].filter(Boolean).join("\n")}`;
    });
  out.push(`# Conversation so far\n${convo.join("\n\n")}`);
  out.push(
    tools.length
      ? [
          "# How to answer (follow exactly)",
          "You act ONLY by calling Reco's tools. Prefer a tool call whenever one fits: naming or updating the case, reading memory or files, searching, drafting, and asking the user a question (use ask_user for questions, never plain text).",
          "To call tools, answer with nothing but one or more lines in this exact form:",
          '<tool_call>{"name":"tool_name","args":{...}}</tool_call>',
          "Arguments must match the tool's JSON Schema. You can call several tools at once, one per line.",
          "Write plain text only when you are finished with this step and have a short update for the user. Never describe a tool call in words instead of making it.",
        ].join("\n")
      : "# How to answer\nWrite your reply as plain text.",
  );
  return out.join("\n\n");
}

/** The JSON object starting at `from` (balanced braces, strings respected), or null. */
function jsonAt(text: string, from: number): { raw: string; end: number } | null {
  const start = text.indexOf("{", from);
  if (start < 0) return null;
  let depth = 0;
  let inStr = false;
  for (let i = start; i < text.length; i++) {
    const ch = text[i];
    if (inStr) {
      if (ch === "\\") i++;
      else if (ch === '"') inStr = false;
    } else if (ch === '"') inStr = true;
    else if (ch === "{") depth++;
    else if (ch === "}" && --depth === 0) return { raw: text.slice(start, i + 1), end: i + 1 };
  }
  return null;
}

// DeepSeek's own tool-call markup, with ASCII or fullwidth bars: <｜DSML｜invoke name="x">…
const DSML = String.raw`[|｜]\s*DSML\s*[|｜]`;
const TAG_JUNK = new RegExp(String.raw`</?\s*(?:${DSML}\s*[\w-]*|tool_calls?|function_calls?|invoke|parameter)\b[^>]*>`, "gi");

/**
 * Pull tool calls out of the reply. Accepts <tool_call>{json}</tool_call> however the model closes
 * it, a bare JSON object, and DeepSeek's DSML invoke blocks. Unknown tools are dropped, and tool-call
 * markup never reaches the user as text.
 */
export function parseReply(reply: string, tools: ToolSpec[]): AIMessage {
  const names = new Set(tools.map((t) => t.name));
  const calls: { id: string; name: string; args: Record<string, unknown>; type: "tool_call" }[] = [];
  const add = (name: string | undefined, args: unknown) => {
    if (!name || !names.has(name)) return false;
    calls.push({ id: `oc_${crypto.randomUUID().slice(0, 12)}`, name, args: (args && typeof args === "object" ? args : {}) as Record<string, unknown>, type: "tool_call" });
    return true;
  };
  const take = (raw: string) => {
    try {
      const j = JSON.parse(raw) as { name?: string; tool?: string; args?: unknown; arguments?: unknown; parameters?: unknown };
      return add(j.name ?? j.tool, j.args ?? j.arguments ?? j.parameters);
    } catch {
      return false;
    }
  };

  let rest = reply;
  // 1. <tool_call>{...}  (closing tag optional: some models close it with their own markup)
  const opens = [...reply.matchAll(/<tool_call>/gi)];
  if (opens.length) {
    let cleaned = "";
    let pos = 0;
    for (const m of opens) {
      const at = m.index ?? 0;
      if (at < pos) continue;
      const obj = jsonAt(reply, at + m[0].length);
      if (obj && take(obj.raw)) {
        cleaned += reply.slice(pos, at);
        pos = obj.end;
      }
    }
    rest = cleaned + reply.slice(pos);
  }

  // 2. DeepSeek DSML: <｜DSML｜invoke name="tool"><｜DSML｜parameter name="k" ...>v</｜DSML｜parameter>…
  const invoke = new RegExp(String.raw`<\s*${DSML}\s*invoke\s+name="([^"]+)"\s*>([\s\S]*?)<\/\s*${DSML}\s*invoke\s*>`, "gi");
  const param = new RegExp(String.raw`<\s*${DSML}\s*parameter\s+name="([^"]+)"([^>]*)>([\s\S]*?)<\/\s*${DSML}\s*parameter\s*>`, "gi");
  rest = rest.replace(invoke, (all, name: string, body: string) => {
    const args: Record<string, unknown> = {};
    for (const p of body.matchAll(param)) {
      const raw = p[3].trim();
      const isString = /string\s*=\s*"true"/i.test(p[2]);
      try {
        args[p[1]] = isString ? raw : JSON.parse(raw);
      } catch {
        args[p[1]] = raw;
      }
    }
    return add(name, args) ? "" : all;
  });

  // 3. A bare JSON object as the whole reply.
  if (!calls.length) {
    const bare = rest.trim().replace(/^```(?:json)?\s*|\s*```$/g, "");
    if (bare.startsWith("{") && take(bare)) rest = "";
  }

  // Never show tool-call markup as text.
  rest = rest.replace(TAG_JUNK, "").trim();
  return new AIMessage({ id: crypto.randomUUID(), content: calls.length ? "" : rest, tool_calls: calls });
}

export class ChatOpenCode extends BaseChatModel {
  constructor(
    private client: OpenCodeClient,
    private modelId: string,
    private tools: ToolSpec[] = [],
  ) {
    super({});
  }

  _llmType() {
    return "opencode-local";
  }

  override bindTools(tools: BindToolsInput[]): Runnable<BaseLanguageModelInput, AIMessageChunk> {
    const specs = tools.map((t) => {
      const f = convertToOpenAITool(t as Parameters<typeof convertToOpenAITool>[0]).function;
      return { name: f.name, description: f.description, parameters: f.parameters };
    });
    return new ChatOpenCode(this.client, this.modelId, specs) as unknown as Runnable<BaseLanguageModelInput, AIMessageChunk>;
  }

  async _generate(messages: BaseMessage[]): Promise<ChatResult> {
    const reply = await this.client.generate(renderPrompt(messages, this.tools), this.modelId);
    const message = parseReply(reply, this.tools);
    return { generations: [{ text: typeof message.content === "string" ? message.content : "", message }] };
  }
}
