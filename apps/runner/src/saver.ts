import { readFileSync, renameSync, writeFileSync } from "node:fs";
import { MemorySaver } from "@langchain/langgraph";

/**
 * LangGraph checkpointer that keeps graph state on disk, so a paused case (waiting for an
 * approval or a reply) survives the app quitting. Same behaviour as MemorySaver, persisted
 * after every write. Small and local; no database needed.
 */
export class FileSaver extends MemorySaver {
  constructor(private file: string) {
    super();
    try {
      const raw = JSON.parse(readFileSync(file, "utf8"));
      this.storage = revive(raw.storage);
      this.writes = revive(raw.writes);
    } catch {
      /* first run */
    }
  }

  /** Write everything to disk now (also after the cloud sync replaces a case's state). */
  flush() {
    const tmp = `${this.file}.tmp`;
    writeFileSync(tmp, JSON.stringify({ storage: this.storage, writes: this.writes }, replacer));
    renameSync(tmp, this.file);
  }

  override async put(...args: Parameters<MemorySaver["put"]>) {
    const r = await super.put(...args);
    this.flush();
    return r;
  }

  override async putWrites(...args: Parameters<MemorySaver["putWrites"]>) {
    await super.putWrites(...args);
    this.flush();
  }

  override async deleteThread(threadId: string) {
    await super.deleteThread(threadId);
    this.flush();
  }
}

// MemorySaver keeps Uint8Arrays; JSON needs them as base64.
function replacer(_k: string, v: unknown) {
  if (v instanceof Uint8Array) return { __u8: Buffer.from(v).toString("base64") };
  return v;
}

// biome-ignore lint: deep revive of arbitrary JSON
function revive(v: any): any {
  if (v && typeof v === "object") {
    if (typeof v.__u8 === "string" && Object.keys(v).length === 1) return new Uint8Array(Buffer.from(v.__u8, "base64"));
    if (Array.isArray(v)) return v.map(revive);
    for (const k of Object.keys(v)) v[k] = revive(v[k]);
  }
  return v;
}
