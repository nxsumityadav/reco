import type { ThreadRow } from "./store";

type Source = NonNullable<Extract<ThreadRow, { type: "agent" }>["sources"]>[number];

/**
 * Split an agent reply into its text and the trailing "Sources:" list. Each source line looks like
 * `1. <title> — "<the exact words>"`, optionally with a URL.
 */
export function splitSources(text: string): { text: string; sources?: Source[] } {
  const m = text.match(/\n\s*\**sources?\**:?\s*\n([\s\S]+)$/i);
  if (!m) return { text: text.trim() };
  const sources = m[1]
    .split("\n")
    .map((l) => l.replace(/^\s*(?:[-*]|\[?\d+\]?[.)]?)\s*/, "").trim())
    .filter(Boolean)
    .map((l) => {
      const url = l.match(/https?:\/\/\S+/)?.[0]?.replace(/[).,]+$/, "");
      // `<title> — "<exact words>"`: split at the dash before the opening quote, and keep any
      // quotes inside the excerpt (e.g. use "Sumit" when addressing them).
      const sep = l.match(/\s+[—–-]\s+(?=[“"])/);
      let title: string;
      let quote: string | undefined;
      if (sep?.index !== undefined) {
        title = l.slice(0, sep.index);
        quote = l
          .slice(sep.index + sep[0].length)
          .replace(/^[“"]/, "")
          .replace(/[”"]\s*[.,]?\s*$/, "")
          .trim();
      } else {
        quote = l.match(/[“"](.{4,})[”"]/)?.[1];
        title = l.replace(/[“"].*[”"]/, "");
      }
      title = title.replace(url ?? "", "").replace(/[\s—–:-]+$/, "").trim();
      return { title: title || url || l, url, excerpt: quote || undefined };
    });
  return { text: text.slice(0, m.index).trim(), sources };
}

