/**
 * Hard real-world files, end to end through the bundled runner: phone photos (sideways, dark and
 * blurry, HEIC), scans, a Hindi invoice, a screenshot, Word, a locked PDF, a damaged file, and a
 * photo of a broken product that only a vision model can explain. The vision model is a local mock
 * that checks it was really sent the image.
 *
 *   pnpm --filter @reco/runner build && pnpm --filter @reco/runner test
 */
import assert from "node:assert/strict";
import { spawn, type ChildProcess } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { createServer, type Server } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, test } from "node:test";

const fixtures = join(import.meta.dirname, "../test-fixtures");
const hasOcr = process.platform === "darwin" && existsSync(join(import.meta.dirname, "../dist/reco-ocr"));
const token = "files-token";
const dir = mkdtempSync(join(tmpdir(), "reco-files-"));
let model: Server;
let runner: ChildProcess;
let base = "";
// What the mock vision model was shown: the MIME type and size of each image.
const shown: { mime: string; bytes: number }[] = [];

const DESCRIPTION =
  "A product photo of a black TV screen. The panel is cracked: lines spread from a point left of centre, across the upper half and down towards the bottom left. No visible text.";

before(async () => {
  model = createServer((req, res) => {
    let body = "";
    req.on("data", (c) => (body += c));
    req.on("end", () => {
      const parsed = JSON.parse(body || "{}");
      const parts = (parsed.messages ?? []).flatMap((m: { content: unknown }) => (Array.isArray(m.content) ? m.content : []));
      const image = parts.find((p: { type: string }) => p.type === "image_url") as { image_url: { url: string } } | undefined;
      const m = image?.image_url.url.match(/^data:([^;]+);base64,(.*)$/);
      if (m) shown.push({ mime: m[1], bytes: Buffer.from(m[2], "base64").length });
      const content = image ? DESCRIPTION : "ok";
      res.setHeader("content-type", "application/json");
      res.end(JSON.stringify({ id: "v", object: "chat.completion", created: 0, model: "mock-vision", choices: [{ index: 0, finish_reason: "stop", message: { role: "assistant", content } }] }));
    });
  });
  await new Promise<void>((r) => model.listen(0, "127.0.0.1", () => r()));
  const modelPort = (model.address() as { port: number }).port;
  const port = 20000 + Math.floor(Math.random() * 2000);
  base = `http://127.0.0.1:${port}`;
  runner = spawn(process.execPath, [join(import.meta.dirname, "../dist/runner.mjs")], {
    env: {
      ...process.env,
      RECO_PORT: String(port),
      RECO_TOKEN: token,
      RECO_DATA_DIR: dir,
      RECO_SECRETS: JSON.stringify({
        // A text-only model first (skipped for photos), then one that can see.
        models: [
          { provider: "deepseek", model: "deepseek-chat", apiKey: "sk-none", label: "DeepSeek" },
          { provider: "custom", model: "mock-vision", apiKey: "sk-test", baseUrl: `http://127.0.0.1:${modelPort}/v1`, label: "Mock" },
        ],
        services: {},
        vault: {},
      }),
    },
    stdio: ["pipe", "pipe", "pipe"],
  });
  runner.stderr?.on("data", (d) => process.stderr.write(d));
  for (let i = 0; i < 100; i++) {
    if (await fetch(`${base}/health`, { headers: { authorization: `Bearer ${token}` } }).then((r) => r.ok).catch(() => false)) return;
    await new Promise((r) => setTimeout(r, 150));
  }
  throw new Error("runner didn't start");
});

after(() => {
  runner?.kill();
  model?.close();
  rmSync(dir, { recursive: true, force: true });
});

const auth = { authorization: `Bearer ${token}` };

async function upload(name: string): Promise<string> {
  const form = new FormData();
  form.append("caseId", "inbox");
  form.append("file", new Blob([readFileSync(join(fixtures, name))]), name);
  const r = await fetch(`${base}/files`, { method: "POST", headers: auth, body: form });
  assert.equal(r.status, 200, await r.clone().text());
  return ((await r.json()) as { id: string }[])[0].id;
}

async function text(id: string, until?: (t: string) => boolean): Promise<string> {
  for (let i = 0; i < 200; i++) {
    const t = ((await (await fetch(`${base}/files/${id}`, { headers: auth })).json()) as { text: string }).text;
    if (!until || until(t)) return t;
    await new Promise((r) => setTimeout(r, 150));
  }
  throw new Error(`file ${id} never got there`);
}

const INVOICE = ["OD43281907112", "FAAB2X1234", "27,990"];

test("a text PDF invoice reads exactly, without OCR", async () => {
  const t = await text(await upload("invoice-text.pdf"));
  for (const s of [...INVOICE, "0B7H3CAW901234X"]) assert.ok(t.includes(s), `missing ${s}: ${t}`);
  assert.ok(!t.includes("read by OCR"));
});

test("a locked PDF and a damaged file say what to ask for", async () => {
  assert.match(await text(await upload("locked.pdf")), /password-protected.*unlocked copy/);
  assert.match(await text(await upload("corrupt.pdf")), /Couldn't read this file.*upload it again/);
});

test("a Word letter reads", { skip: process.platform !== "darwin" && "textutil is macOS-only; mammoth covers .docx elsewhere" }, async () => {
  assert.match(await text(await upload("letter.docx")), /stopped powering on after 7 months/);
});

for (const name of ["invoice-scanned.pdf", "invoice-sideways.jpg", "invoice-dark-blurry.jpg", "invoice-iphone.heic"]) {
  test(`OCR: ${name}`, { skip: !hasOcr && "needs the Mac OCR helper" }, async () => {
    const t = await text(await upload(name));
    for (const s of INVOICE) assert.ok(t.includes(s), `missing ${s} in ${name}: ${t}`);
    assert.match(t, /Check amounts and IDs/);
  });
}

test("OCR: a mixed PDF keeps the typed page and reads the scanned one", { skip: !hasOcr && "needs the Mac OCR helper" }, async () => {
  const t = await text(await upload("mixed.pdf"));
  assert.match(t, /--- Page 1 ---\nPage one: complaint letter/);
  assert.match(t, /--- Page 2 \(scanned, read by OCR\) ---/);
  assert.ok(t.includes("OD43281907112"));
});

test("OCR: a Hindi invoice reads in Devanagari", { skip: !hasOcr && "needs the Mac OCR helper" }, async () => {
  const t = await text(await upload("invoice-hindi.png"));
  for (const s of ["OD99887766", "वॉशिंग मशीन", "18,500", "वारंटी"]) assert.ok(t.includes(s), `missing ${s}: ${t}`);
});

test("a photo of a broken product is described by a model that can see", async () => {
  const before = shown.length;
  const t = await text(await upload("damaged-tv.png"), (x) => x.includes("What the image shows"));
  assert.match(t, /described by Mock, mock-vision/);
  assert.match(t, /panel is cracked/);
  // Other photos may still be describing in the background, so check every image sent, not a count.
  const sent = shown.slice(before);
  assert.ok(sent.length >= 1, "the vision model was shown the photo");
  if (hasOcr) for (const s of sent) {
    assert.equal(s.mime, "image/jpeg");
    assert.ok(s.bytes < 400_000, `image was downsized (${s.bytes} bytes)`);
  }
});

test("an iPhone HEIC photo reaches the vision model as a JPEG", { skip: !hasOcr && "needs the Mac OCR helper" }, async () => {
  const before = shown.length;
  await text(await upload("invoice-iphone.heic"), (x) => x.includes("What the image shows"));
  assert.equal(shown.slice(before)[0]?.mime, "image/jpeg");
});
