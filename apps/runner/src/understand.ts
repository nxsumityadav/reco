/**
 * Turning a person's files into something the agent can work with.
 *
 * Two layers, both free:
 * 1. Reading, on the device. Text layers in PDFs, Word files, emails, and OCR for photos, scans and
 *    screenshots. On a Mac, OCR is Apple's Vision framework (the `reco-ocr` helper next to the
 *    runner): offline, English plus Hindi and Marathi. Other platforms plug in their own reader
 *    here (Android: ML Kit text recognition; iOS: Vision; Windows: Windows.Media.Ocr); where none is
 *    available, PDFs still read through unpdf and photos fall back to layer 2.
 * 2. Seeing, with the person's own AI model. Photos (a cracked screen, a dented box, a wrong item)
 *    are described by a vision-capable model they already use, so the agent knows what's damaged
 *    and where. The description is saved with the file and never leaves for anywhere else.
 */
import { execFile } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { extractText, getDocumentProxy } from "unpdf";

const run = promisify(execFile);

export type FileKind = "pdf" | "image" | "email" | "doc";
export interface ReadResult {
  kind: FileKind;
  text: string;
  /** Worth showing to a vision model: photos, and scans whose text came out poorly. */
  needsVision: boolean;
}

const MAX_TEXT = 40_000;
const IMAGE = /\.(png|jpe?g|heic|heif|webp|gif|tiff?|bmp)$/i;
const OCR_NOTE = "Read by OCR on this Mac. Check amounts and IDs against the image: ₹ next to digits can read as 2, and 0/O or 1/I can swap.";

/** The Mac OCR helper, if this install has one. */
export function ocrBinary(): string | null {
  const here = dirname(fileURLToPath(import.meta.url));
  const candidates = [process.env.RECO_OCR_BIN, join(here, "reco-ocr"), join(here, "..", "dist", "reco-ocr")];
  return process.platform === "darwin" ? (candidates.find((p) => p && existsSync(p)) ?? null) : null;
}

interface OcrPage {
  text: string;
  confidence: number;
  ocr: boolean;
}

/** Runs the helper on a file. Null when there's no helper; throws with a readable message on failure. */
async function ocr(path: string): Promise<OcrPage[] | null> {
  const bin = ocrBinary();
  if (!bin) return null;
  let out: string;
  try {
    ({ stdout: out } = await run(bin, ["read", path], { timeout: 120_000, maxBuffer: 20 * 1024 * 1024 }));
  } catch (e) {
    out = (e as { stdout?: string }).stdout ?? "";
  }
  const r = JSON.parse(out || "{}") as { pages?: OcrPage[]; error?: string };
  if (r.error) throw new Error(r.error);
  return r.pages ?? [];
}

/** A JPEG for vision models: upright, long side ≤ 1600px, HEIC turned into JPEG. */
export async function visionJpeg(bytes: Buffer, name: string): Promise<{ data: Buffer; mime: string } | null> {
  const bin = ocrBinary();
  if (bin) {
    const dir = mkdtempSync(join(tmpdir(), "reco-img-"));
    try {
      const src = join(dir, `in${name.match(/\.[a-z0-9]+$/i)?.[0] ?? ".bin"}`);
      const out = join(dir, "out.jpg");
      writeFileSync(src, bytes);
      await run(bin, ["jpeg", src, out, "1600"], { timeout: 60_000 });
      return { data: readFileSync(out), mime: "image/jpeg" };
    } catch {
      /* fall through to the original bytes */
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }
  // No helper: send common formats as they are, if they're not huge.
  const mime = /\.png$/i.test(name) ? "image/png" : /\.jpe?g$/i.test(name) ? "image/jpeg" : /\.webp$/i.test(name) ? "image/webp" : /\.gif$/i.test(name) ? "image/gif" : null;
  return mime && bytes.length < 5 * 1024 * 1024 ? { data: bytes, mime } : null;
}

async function withTemp<T>(bytes: Buffer, name: string, fn: (path: string) => Promise<T>): Promise<T> {
  const dir = mkdtempSync(join(tmpdir(), "reco-read-"));
  try {
    const path = join(dir, name.replace(/[^\w.\-]+/g, "_").slice(-80) || "file");
    writeFileSync(path, bytes);
    return await fn(path);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

async function pdfText(bytes: Buffer): Promise<string> {
  const pdf = await getDocumentProxy(new Uint8Array(bytes));
  const { text } = await extractText(pdf, { mergePages: false });
  return (Array.isArray(text) ? text : [text]).map((t, i) => `--- Page ${i + 1} ---\n${t.trim()}`).join("\n\n");
}

const stripHtml = (html: string) =>
  html
    .replace(/<(script|style|noscript|svg)[\s\S]*?<\/\1>/gi, " ")
    .replace(/<br\s*\/?>|<\/(p|div|li|h\d|tr)>/gi, "\n")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/[ \t]+/g, " ")
    .replace(/\n\s*\n+/g, "\n\n")
    .trim();

/** Word, RTF, OpenDocument: macOS's own textutil on a Mac; mammoth (pure JS) for .docx elsewhere. */
async function officeText(bytes: Buffer, name: string): Promise<string> {
  if (process.platform === "darwin") {
    return withTemp(bytes, name, async (path) => (await run("/usr/bin/textutil", ["-convert", "txt", "-stdout", path], { timeout: 30_000, maxBuffer: 20 * 1024 * 1024 })).stdout);
  }
  if (/\.docx$/i.test(name)) {
    const mammoth = (await import("mammoth")).default;
    return (await mammoth.extractRawText({ buffer: bytes })).value;
  }
  throw new Error("This document type can only be read on a Mac for now");
}

const clip = (t: string) => (t.length > MAX_TEXT ? `${t.slice(0, MAX_TEXT)}\n(… cut here; the file is longer)` : t);

/** Reads a file into text for the agent. Never throws: a file that can't be read says so plainly. */
export async function readFile(name: string, bytes: Buffer): Promise<ReadResult> {
  const lower = name.toLowerCase();
  const isPdf = lower.endsWith(".pdf") || bytes.subarray(0, 5).toString() === "%PDF-";
  try {
    if (isPdf) {
      const pages = await withTemp(bytes, name, ocr).catch((e: Error) => {
        if (/password/i.test(e.message)) throw e;
        return null; // helper failed: fall back to unpdf
      });
      if (pages) {
        const scanned = pages.filter((p) => p.ocr);
        const text = pages.map((p, i) => `--- Page ${i + 1}${p.ocr ? " (scanned, read by OCR)" : ""} ---\n${p.text.trim()}`).join("\n\n");
        const poor = scanned.some((p) => p.confidence < 0.6 || p.text.trim().length < 20);
        return {
          kind: "pdf",
          text: clip((scanned.length ? `${OCR_NOTE}\n\n` : "") + (text.trim() || "(No text found in this PDF.)")),
          needsVision: poor,
        };
      }
      const text = await pdfText(bytes);
      const empty = text.replace(/--- Page \d+ ---/g, "").trim().length < 20;
      return {
        kind: "pdf",
        text: clip(empty ? "(This PDF looks like a scan and there's no OCR on this device. Ask the user for the key details, or a photo of it.)" : text),
        needsVision: empty,
      };
    }
    if (IMAGE.test(lower)) {
      const pages = await withTemp(bytes, name, ocr);
      const t = pages?.[0]?.text.trim() ?? "";
      const conf = pages?.[0]?.confidence ?? 0;
      const text = !pages
        ? "(Photo. No OCR on this device; see the description below if there is one.)"
        : t
          ? `Text in the photo:\n${t}\n\n${OCR_NOTE}${conf < 0.6 ? " Parts were hard to read." : ""}`
          : "(No readable text in this photo.)";
      return { kind: "image", text: clip(text), needsVision: true };
    }
    if (lower.endsWith(".eml")) return { kind: "email", text: clip(bytes.toString("utf8")), needsVision: false };
    if (/\.(docx?|rtf|odt|pages)$/.test(lower)) {
      if (lower.endsWith(".pages")) return { kind: "doc", text: "(Pages documents can't be read. Ask the user to export it as PDF or Word.)", needsVision: false };
      return { kind: "doc", text: clip((await officeText(bytes, name)).trim() || "(This document is empty.)"), needsVision: false };
    }
    if (/\.(html?|htm)$/.test(lower)) return { kind: "doc", text: clip(stripHtml(bytes.toString("utf8"))), needsVision: false };
    if (/\.(txt|md|csv|tsv|json|xml|log)$/.test(lower) || !/[\x00-\x08\x0e-\x1f]/.test(bytes.subarray(0, 2000).toString("latin1"))) {
      return { kind: "doc", text: clip(bytes.toString("utf8")), needsVision: false };
    }
    return { kind: "doc", text: `(Reco can't read ${name.split(".").pop()?.toUpperCase() ?? "this"} files yet. Ask the user for a PDF, photo or Word copy.)`, needsVision: false };
  } catch (e) {
    const msg = (e instanceof Error ? e.message : String(e)).replace(/[.\s]+$/, "");
    if (/password/i.test(msg)) return { kind: "pdf", text: "(This PDF is password-protected. Ask the user for an unlocked copy or a screenshot of the pages that matter.)", needsVision: false };
    return {
      kind: isPdf ? "pdf" : IMAGE.test(lower) ? "image" : "doc",
      text: `(Couldn't read this file: ${msg}. It may be damaged. Ask the user to upload it again or send a photo.)`,
      needsVision: false,
    };
  }
}

/** What vision models are asked about a photo. */
export const VISION_PROMPT = `You're helping someone in India prepare a consumer complaint. Describe this image factually, for an agent who can't see it.
- What it is: a product photo, a screenshot, an invoice or receipt, a label, a package, a document.
- The product: type, brand and model if visible, colour.
- Damage or defects: what exactly is wrong (cracked, dented, scratched, broken, leaking, missing part, wrong item, used or dirty) and precisely where on the item.
- Visible text that matters: order or invoice numbers, serial and model numbers, dates, amounts (with ₹), names of sellers.
- Whether it's clear enough to use as proof; if it's blurry, dark or cropped, say what part is unclear.
Only describe what you can see. Don't guess what isn't visible. Plain text, under 180 words.`;

/** Providers whose usual models can look at images, best first. Others are tried after these. */
export const VISION_ORDER = ["gemini", "anthropic", "openai", "sarvam", "openrouter", "mistral", "custom", "opencode"];
export const NO_VISION = new Set(["deepseek", "opencode-local"]);
/** Sarvam models that read images well (tested on an invoice and a damaged-product photo). */
export const SARVAM_VISION = ["glm5.3-flash"];

/** Whether a saved model is worth showing a photo to. */
export function canSee(m: { provider: string; model: string }): boolean {
  if (NO_VISION.has(m.provider)) return false;
  if (m.provider === "sarvam") return SARVAM_VISION.includes(m.model);
  return true;
}
