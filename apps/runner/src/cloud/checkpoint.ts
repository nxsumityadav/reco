/**
 * Moving one case's agent state (its LangGraph thread) between the Mac and the cloud.
 *
 * Only the latest checkpoint of each namespace travels, with its pending writes (that's where a
 * paused question or approval lives), so a run paused in the cloud can be resumed on the Mac. The
 * saved bytes are LangGraph's own JSON, kept as text so the vault scrubber can see inside them.
 *
 * Before it leaves the Mac, the state loses what came from the person's own files: the system prompt
 * (rebuilt at the start of every run anyway) and the text case_files returned.
 */
import type { MemorySaver } from "@langchain/langgraph";

type Bytes = Uint8Array;
type Stored = [Bytes, Bytes, string | undefined];
type Write = [string, string, Bytes, string?];
/** MemorySaver keeps these as protected fields; FileSaver is a MemorySaver. */
type Internals = { storage: Record<string, Record<string, Record<string, Stored>>>; writes: Record<string, Record<string, Write>> };

/** Text if it's valid UTF-8 (LangGraph's JSON always is), else base64. */
type Blob = { t: string } | { b: string };

export interface SavedThread {
  v: 1;
  ns: Record<string, { id: string; parent?: string; checkpoint: Blob; metadata: Blob; writes: Record<string, [string, string, Blob, string?]> }>;
}

const utf8 = new TextDecoder("utf-8", { fatal: true });
const toBlob = (b: Bytes): Blob => {
  try {
    return { t: utf8.decode(b) };
  } catch {
    return { b: Buffer.from(b).toString("base64") };
  }
};
const fromBlob = (x: Blob): Bytes => ("t" in x ? new TextEncoder().encode(x.t) : new Uint8Array(Buffer.from(x.b, "base64")));

const key = (thread: string, ns: string, id: string) => JSON.stringify([thread, ns, id]);

/** The case's latest state, ready to send. Null when the case has never run. */
export function exportThread(saver: MemorySaver, threadId: string, opts: { stripFiles?: boolean } = {}): SavedThread | null {
  const m = saver as unknown as Internals;
  const spaces = m.storage[threadId];
  if (!spaces || !Object.keys(spaces).length) return null;
  const out: SavedThread = { v: 1, ns: {} };
  for (const [ns, cps] of Object.entries(spaces)) {
    const id = Object.keys(cps).sort().at(-1);
    if (!id) continue;
    const [cp, meta, parent] = cps[id];
    const writes = m.writes[key(threadId, ns, id)] ?? {};
    out.ns[ns] = {
      id,
      ...(parent ? { parent } : {}),
      checkpoint: opts.stripFiles ? stripFiles(toBlob(cp)) : toBlob(cp),
      metadata: toBlob(meta),
      writes: Object.fromEntries(Object.entries(writes).map(([k, [task, channel, value, path]]) => [k, [task, channel, toBlob(value), path ?? ""]])),
    };
  }
  return Object.keys(out.ns).length ? out : null;
}

/** Replace the case's state with one that came from the other side. Flushes when it's a FileSaver. */
export function importThread(saver: MemorySaver, threadId: string, saved: SavedThread | null) {
  const m = saver as unknown as Internals;
  // Drop what's there (older checkpoints and writes of this thread), then lay down the new latest.
  delete m.storage[threadId];
  for (const k of Object.keys(m.writes)) if (k.startsWith(`[${JSON.stringify(threadId)},`)) delete m.writes[k];
  if (saved?.v === 1) {
    m.storage[threadId] = {};
    for (const [ns, s] of Object.entries(saved.ns)) {
      m.storage[threadId][ns] = { [s.id]: [fromBlob(s.checkpoint), fromBlob(s.metadata), s.parent] };
      const w = Object.entries(s.writes);
      if (w.length) m.writes[key(threadId, ns, s.id)] = Object.fromEntries(w.map(([k, [task, channel, value, path]]) => [k, [task, channel, fromBlob(value), path ?? ""]]));
    }
  }
  (saver as unknown as { flush?: () => void }).flush?.();
}

/** Cases with any saved state in this saver. */
export function threadIds(saver: MemorySaver): string[] {
  return Object.keys((saver as unknown as Internals).storage);
}

const FILE_TOOLS = new Set(["case_files"]);
const KEPT = "(The text of the user's files stays on their Mac. Call case_files again if you need it.)";

/** Remove the person's file text from a checkpoint: the system prompt and case_files results. */
function stripFiles(blob: Blob): Blob {
  if (!("t" in blob)) return blob;
  try {
    const cp = JSON.parse(blob.t) as { channel_values?: { system?: unknown; messages?: unknown[] } };
    const v = cp.channel_values;
    if (!v) return blob;
    if (typeof v.system === "string") v.system = "";
    if (Array.isArray(v.messages)) {
      // Tool results answer a tool call by id; find the ids of case_files calls.
      const ids = new Set<string>();
      for (const msg of v.messages as LcMessage[]) for (const c of kwargs(msg)?.tool_calls ?? []) if (FILE_TOOLS.has(c.name)) ids.add(c.id);
      for (const msg of v.messages as LcMessage[]) {
        const k = kwargs(msg);
        if (k?.tool_call_id && ids.has(k.tool_call_id)) k.content = KEPT;
      }
    }
    return { t: JSON.stringify(cp) };
  } catch {
    return blob;
  }
}

type LcMessage = { lc?: number; kwargs?: { tool_calls?: { id: string; name: string }[]; tool_call_id?: string; content?: unknown } } & Record<string, unknown>;
const kwargs = (m: LcMessage) => (m && typeof m === "object" ? (m.kwargs ?? (m as LcMessage["kwargs"])) : undefined);
