import type { BaseChatModel } from "@langchain/core/language_models/chat_models";
import { HumanMessage, RemoveMessage, SystemMessage, ToolMessage, type BaseMessage } from "@langchain/core/messages";
import type { MemoryFile } from "./services";

/**
 * Keeps what the model reads on every call small without losing what matters:
 * - long case threads are folded into a running summary (the last turns stay word for word),
 * - old tool output (search results, pages, emails) is trimmed once Reco has used it,
 * - memory comes in as an index plus the files that matter to this case; the rest on request.
 * Every model call re-reads all of this, so smaller context means cheaper, faster and more focused.
 */

const size = (m: BaseMessage) => (typeof m.content === "string" ? m.content.length : JSON.stringify(m.content).length);

/** Fold the thread when it's past this many characters (~25k tokens). */
const FOLD_AT = 100_000;
/** Messages kept word for word after a fold. */
const KEEP_RECENT = 12;
/** Tool output older than the last few messages is cut to this. */
const OLD_TOOL_CHARS = 1500;

/** Where to cut: the start of a user turn, so tool calls and their results are never split. */
function cutIndex(messages: BaseMessage[]): number {
  for (let i = messages.length - KEEP_RECENT; i > 0; i--) {
    if (messages[i] instanceof HumanMessage || messages[i].getType?.() === "human") return i;
  }
  return 0;
}

const transcript = (messages: BaseMessage[]) =>
  messages
    .map((m) => {
      const t = m.getType?.() ?? "";
      const text = (typeof m.content === "string" ? m.content : JSON.stringify(m.content)).slice(0, t === "tool" ? 1200 : 4000);
      const calls = "tool_calls" in m && Array.isArray(m.tool_calls) && m.tool_calls.length ? ` [called ${m.tool_calls.map((c) => c.name).join(", ")}]` : "";
      return `${t === "human" ? "User" : t === "ai" ? "Reco" : t === "tool" ? "Tool result" : t}${calls}: ${text}`;
    })
    .join("\n\n");

/**
 * If the thread is long, summarize everything before the recent turns and return the messages to
 * remove plus the new summary. Returns null when there's nothing to fold.
 */
export async function foldThread(
  model: BaseChatModel,
  messages: BaseMessage[],
  previous: string,
  onUsage?: (u: { input: number; cached: number; output: number }) => void,
): Promise<{ remove: BaseMessage[]; summary: string } | null> {
  if (messages.length <= KEEP_RECENT + 4 || messages.reduce((n, m) => n + size(m), 0) < FOLD_AT) return null;
  const cut = cutIndex(messages);
  if (cut <= 0) return null;
  const old = messages.slice(0, cut);
  const reply = await model.invoke([
    new SystemMessage(
      "You keep the working notes for Reco, an agent resolving one consumer dispute. Merge the earlier notes and the transcript into one updated summary for Reco to read before its next step. Keep, exactly: order IDs, amounts, dates, names, email addresses, ticket numbers, what each party said and offered, what was sent and to whom, what the user decided or asked for, verified sources and URLs, open promises and deadlines. Drop chit-chat and raw tool output already used. Plain bullet points under: Facts, What happened (dated), Decisions and preferences, Open items. Under 600 words.",
    ),
    new HumanMessage(`Earlier notes:\n${previous || "(none)"}\n\nTranscript to fold in:\n${transcript(old)}`),
  ]);
  const u = reply.usage_metadata;
  if (u) onUsage?.({ input: u.input_tokens ?? 0, cached: 0, output: u.output_tokens ?? 0 });
  const summary = typeof reply.content === "string" ? reply.content.trim() : "";
  if (!summary) return null;
  return { remove: old, summary };
}

export const removals = (ms: BaseMessage[]) => ms.filter((m) => m.id).map((m) => new RemoveMessage({ id: m.id! }));

/** What the model is sent: old tool results trimmed (the full text stays in the checkpoint). */
export function lean(messages: BaseMessage[]): BaseMessage[] {
  const recentFrom = messages.length - 6;
  return messages.map((m, i) => {
    if (i >= recentFrom || !(m instanceof ToolMessage)) return m;
    const text = typeof m.content === "string" ? m.content : JSON.stringify(m.content);
    if (text.length <= OLD_TOOL_CHARS) return m;
    return new ToolMessage({
      id: m.id,
      tool_call_id: m.tool_call_id,
      name: m.name,
      content: `${text.slice(0, OLD_TOOL_CHARS)}\n… (trimmed; already used. Call the tool again if you need the rest.)`,
    });
  });
}

/** All memory if it's small; otherwise the index plus files that mention this case's brand or the user. */
export function pickMemory(files: MemoryFile[], hints: string[]): { index: string; files: string; more: string[] } {
  const index = files.find((m) => m.path === "MEMORY.md")?.content ?? "";
  const rest = files.filter((m) => m.path !== "MEMORY.md");
  const total = rest.reduce((n, m) => n + m.content.length, 0);
  const fmt = (ms: MemoryFile[]) => ms.map((m) => `## ${m.path}\n${m.content}`).join("\n\n");
  if (total <= 6000) return { index, files: fmt(rest), more: [] };
  const words = hints
    .flatMap((h) => h.toLowerCase().split(/[^a-z0-9]+/))
    .filter((w) => w.length > 2 && !["the", "and", "for", "with", "unknown", "other"].includes(w));
  const relevant = (m: MemoryFile) =>
    /^(user|profile|preferences|me)\b|\/(user|profile|preferences)\b/.test(m.path) || words.some((w) => m.path.toLowerCase().includes(w) || m.content.toLowerCase().includes(w));
  const picked = rest.filter(relevant).slice(0, 8);
  return { index, files: fmt(picked), more: rest.filter((m) => !picked.includes(m)).map((m) => m.path) };
}
