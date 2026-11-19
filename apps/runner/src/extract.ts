import { extractText, getDocumentProxy } from "unpdf";

/** Turn an uploaded file into text the model can read. PDFs are parsed; images are described by name. */
export async function extract(name: string, bytes: Buffer): Promise<{ kind: "pdf" | "image" | "email" | "doc"; text: string }> {
  const lower = name.toLowerCase();
  if (lower.endsWith(".pdf")) {
    try {
      const pdf = await getDocumentProxy(new Uint8Array(bytes));
      const { text } = await extractText(pdf, { mergePages: true });
      return { kind: "pdf", text: (Array.isArray(text) ? text.join("\n") : text).slice(0, 40_000) || "(No text found in this PDF. It may be a scan.)" };
    } catch {
      return { kind: "pdf", text: "(Couldn't read this PDF.)" };
    }
  }
  if (/\.(png|jpe?g|heic|webp|gif)$/.test(lower)) return { kind: "image", text: `(Image: ${name}. Ask the user what it shows if it matters.)` };
  if (lower.endsWith(".eml")) return { kind: "email", text: bytes.toString("utf8").slice(0, 40_000) };
  return { kind: "doc", text: bytes.toString("utf8").slice(0, 40_000) };
}
