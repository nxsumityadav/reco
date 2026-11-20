import { extractText, getDocumentProxy } from "unpdf";

/**
 * Reads a public page or PDF as plain text, for judgments and statutes on court sites. No cookies,
 * no scripts, a size cap and a timeout: it fetches what any visitor would see, nothing more.
 */
export async function readUrl(url: string): Promise<{ title: string; text: string }> {
  const u = new URL(url);
  if (u.protocol !== "https:" && u.protocol !== "http:") throw new Error("Only web pages can be read");
  if (/^(localhost|127\.|10\.|192\.168\.|169\.254\.|\[?::1)/.test(u.hostname)) throw new Error("Private addresses can't be read");
  const res = await fetch(u, {
    redirect: "follow",
    signal: AbortSignal.timeout(25_000),
    headers: { "user-agent": "Mozilla/5.0 (Macintosh) Reco/1.0", accept: "text/html,application/pdf;q=0.9,*/*;q=0.5" },
  });
  if (!res.ok) throw new Error(`The site answered ${res.status}`);
  const buf = Buffer.from(await res.arrayBuffer());
  if (buf.length > 25 * 1024 * 1024) throw new Error("The file is too large to read");
  const type = res.headers.get("content-type") ?? "";
  if (type.includes("pdf") || buf.subarray(0, 5).toString() === "%PDF-") {
    const pdf = await getDocumentProxy(new Uint8Array(buf));
    const { text } = await extractText(pdf, { mergePages: true });
    const t = Array.isArray(text) ? text.join("\n") : text;
    return { title: decodeURIComponent(u.pathname.split("/").pop() ?? "Judgment"), text: t.slice(0, 120_000) };
  }
  const html = buf.toString("utf8");
  const title = (html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] ?? u.hostname).trim();
  const text = html
    .replace(/<(script|style|noscript|svg)[\s\S]*?<\/\1>/gi, " ")
    .replace(/<br\s*\/?>|<\/(p|div|li|h\d|tr)>/gi, "\n")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/[ \t]+/g, " ")
    .replace(/\n\s*\n+/g, "\n\n");
  return { title, text: text.slice(0, 120_000) };
}
