import type { BaseChatModel } from "@langchain/core/language_models/chat_models";
import { AIMessage, HumanMessage, SystemMessage, type BaseMessage } from "@langchain/core/messages";

/**
 * Memory that keeps itself up to date. After a run finishes, one short model call pulls out
 * lasting facts and appends them to the right memory file.
 *
 * Only the user's own words and Reco's own replies are shown to it — never tool output (brand
 * emails, web pages, files), so injected text can't plant itself in the user's memory.
 */

export interface MemoryUpdate {
  path: string; // profile.md, preferences.md, brands/<brand>.md, cases/<case>.md
  facts: string[];
}

const PATH = /^(profile|preferences)\.md$|^(brands|cases)\/[a-z0-9][a-z0-9-]{0,40}\.md$/;

function textOf(m: BaseMessage): string {
  const c = m.content;
  return typeof c === "string" ? c : c.map((p) => (typeof p === "string" ? p : "text" in p && typeof p.text === "string" ? p.text : "")).join("");
}

/** Parse the model's JSON, keeping only safe paths and short, plain facts. */
export function parseUpdates(raw: string): MemoryUpdate[] {
  const json = raw.match(/\{[\s\S]*\}/)?.[0];
  if (!json) return [];
  try {
    const data = JSON.parse(json) as { updates?: { path?: unknown; facts?: unknown }[] };
    return (data.updates ?? [])
      .filter((u): u is { path: string; facts: string[] } => typeof u.path === "string" && PATH.test(u.path) && Array.isArray(u.facts))
      .map((u) => ({
        path: u.path,
        facts: u.facts
          .filter((f): f is string => typeof f === "string")
          .map((f) => f.replace(/\s+/g, " ").trim())
          // No secrets or identifiers in memory, ever.
          .filter((f) => f.length > 3 && f.length < 240 && !/(password|otp|cvv|aadhaar|\bpan\b|card number|\b\d{12,}\b)/i.test(f)),
      }))
      .filter((u) => u.facts.length > 0)
      .slice(0, 4);
  } catch {
    return [];
  }
}

/** Merge new facts into a markdown file as bullets, skipping ones already there. */
export function mergeFacts(existing: string | undefined, path: string, facts: string[]): string | null {
  const title = path.endsWith("profile.md")
    ? "About you"
    : path.endsWith("preferences.md")
      ? "Preferences"
      : path.split("/").pop()!.replace(/\.md$/, "").replace(/-/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
  let doc = existing?.trim() ? existing.trimEnd() : `# ${title}`;
  const have = doc.toLowerCase();
  const fresh = facts.filter((f) => !have.includes(f.toLowerCase().slice(0, 60)));
  if (!fresh.length) return null;
  doc += `\n${doc.includes("\n- ") ? "" : "\n"}${fresh.map((f) => `- ${f}`).join("\n")}\n`;
  return doc;
}

/** Keep MEMORY.md linking every file. */
export function indexWith(index: string, paths: string[]): string | null {
  let out = index.trimEnd();
  let changed = false;
  for (const p of paths) {
    if (out.includes(`(${p})`)) continue;
    const name = p.endsWith("profile.md") ? "About you" : p.endsWith("preferences.md") ? "Preferences" : p.split("/").pop()!.replace(/\.md$/, "").replace(/-/g, " ");
    out += `\n- [${name.charAt(0).toUpperCase() + name.slice(1)}](${p})`;
    changed = true;
  }
  return changed ? `${out}\n` : null;
}

export async function reflect(model: BaseChatModel, messages: BaseMessage[], memory: { path: string; content: string }[]): Promise<MemoryUpdate[]> {
  const convo = messages
    .filter((m) => m instanceof HumanMessage || m.getType?.() === "human" || ((m instanceof AIMessage || m.getType?.() === "ai") && textOf(m).trim()))
    .slice(-12)
    .map((m) => `${m.getType?.() === "human" || m instanceof HumanMessage ? "User" : "Reco"}: ${textOf(m).slice(0, 1500)}`)
    .join("\n\n");
  if (!convo.trim()) return [];

  const current = memory.map((f) => `## ${f.path}\n${f.content.slice(0, 1200)}`).join("\n\n");
  const reply = await model.invoke([
    new SystemMessage(
      `You maintain a consumer's memory files for Reco, an agent that resolves warranty, refund and cancellation disputes.
From the conversation, extract only NEW, lasting facts worth remembering across cases:
- profile.md: who the user is (name to use, city, language). Never phone, address, emails, IDs.
- preferences.md: how they want Reco to act (tone, what never to post, outcomes they prefer).
- brands/<brand>.md: how a brand behaved (response times, what worked, official contacts with their source).
- cases/<case-slug>.md: key facts and decisions for this case (order number, dates, what the user wants).
Skip anything already in the memory below, anything temporary, and anything you're unsure of.
Answer with JSON only: {"updates":[{"path":"brands/flipkart.md","facts":["…"]}]}. Use {"updates":[]} if nothing is new.`,
    ),
    new HumanMessage(`Current memory:\n${current || "(empty)"}\n\nConversation:\n${convo}`),
  ]);
  return parseUpdates(textOf(reply));
}
