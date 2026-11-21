import { LIMITS, uploadBlocked } from "./limits";
import { createReadStream, existsSync, readFileSync, statSync } from "node:fs";
import { Hono } from "hono";
import { cors } from "hono/cors";
import { streamSSE } from "hono/streaming";
import { readFile } from "./understand";
import type { TelegramBridge } from "./telegram";
import type { Runner } from "./runs";
import type { CloudLink } from "./cloud/link";
import { seedMemory } from "./onboarding";
import type { Settings, Store } from "./store";

type Listener = (e: { type: string; caseId?: string; text?: string }) => void;

/**
 * The local API the desktop app talks to. Bound to 127.0.0.1 only, and every request needs the
 * per-launch token the app passed in, so other apps and websites on this Mac can't use it.
 */
export function createServer(opts: { store: Store; runner: () => Runner; token: string; listeners: Set<Listener>; telegram?: () => TelegramBridge | null; cloud?: CloudLink }) {
  const { store, token, listeners } = opts;
  const app = new Hono();

  app.use("*", cors({ origin: ["http://localhost:1420", "tauri://localhost", "http://tauri.localhost"], allowHeaders: ["authorization", "content-type"] }));
  app.use("*", async (c, next) => {
    if (c.req.method === "OPTIONS") return next();
    const auth = c.req.header("authorization") ?? `Bearer ${c.req.query("token") ?? ""}`;
    if (auth !== `Bearer ${token}`) return c.json({ error: "unauthorized" }, 401);
    return next();
  });

  app.onError((err, c) => c.json({ error: err.message }, 400));

  app.get("/health", (c) => c.json({ ok: true }));

  app.get("/state", (c) =>
    c.json({
      cases: store.cases().map((x) => ({ ...x, running: opts.runner().isRunning(x.id) })),
      approvals: store
        .cases()
        .flatMap((x) => store.thread(x.id).filter((r) => (r.type === "approval" || r.type === "question" || r.type === "handoff" || r.type === "plan" || r.type === "connect") && r.status === "pending").map((r) => ({ caseId: x.id, row: r }))),
      settings: store.settings(),
      runner: opts.runner().status(),
    }),
  );

  // Delete all data (cases, files, memory, history); keeps the profile and keys.
  app.post("/data/wipe", (c) => {
    store.wipeData();
    listeners.forEach((l) => l({ type: "state" }));
    return c.json({ ok: true });
  });

  // Delete account and data. The app restarts the runner right after, so no in-memory state survives.
  app.delete("/all", (c) => {
    store.wipe();
    return c.json({ ok: true });
  });

  // Settings and profile (non-secret)
  app.patch("/settings", async (c) => c.json(store.saveSettings(await c.req.json())));
  // The app's Reco account session, for Reco Cloud. Held in memory, never written to disk.
  // Telegram: whether a bot is set up, and the code to link a chat.
  app.get("/telegram", (c) => {
    const t = opts.telegram?.();
    return c.json(t ? { configured: true, ...t.status() } : { configured: false });
  });
  app.post("/telegram/test", async (c) => {
    await opts.telegram?.()?.sendTest();
    return c.json({ ok: true });
  });
  app.post("/telegram/level", async (c) => {
    const { level } = (await c.req.json()) as { level?: string };
    opts.telegram?.()?.setLevel(level === "needs_me" ? "needs_me" : "all");
    return c.json(opts.telegram?.()?.status() ?? { configured: false });
  });
  app.post("/telegram/unpair", (c) => {
    opts.telegram?.()?.unpair();
    return c.json(opts.telegram?.()?.status() ?? { configured: false });
  });
  app.post("/cloud", async (c) => {
    const b = (await c.req.json().catch(() => ({}))) as { url?: string; token?: string; anonKey?: string };
    const s = b.url && b.token ? { url: String(b.url), token: String(b.token), ...(b.anonKey ? { anonKey: String(b.anonKey) } : {}) } : null;
    if (opts.cloud) opts.cloud.set(s);
    else opts.runner().setCloud(s);
    return c.json({ ok: true });
  });
  // Reco 24/7: is this Mac signed in, and when did the cases last sync with the cloud.
  app.get("/cloud", (c) => c.json(opts.cloud?.status() ?? { signedIn: false, sync: null }));

  // Finish onboarding: save the answers, then write what Reco learned to memory.
  app.post("/onboarding", async (c) => {
    const body = await c.req.json<Partial<Settings>>();
    const cur = store.settings();
    const next = store.saveSettings({
      profile: { ...cur.profile, ...body.profile },
      prefs: { ...cur.prefs, ...body.prefs },
      ...(body.mode ? { mode: body.mode } : {}),
      onboarded: true,
    });
    const memory = seedMemory(store, next);
    listeners.forEach((l) => l({ type: "state" }));
    return c.json({ settings: next, memory });
  });

  // Cases
  app.post("/cases", async (c) => {
    const { text, fileIds, model } = await c.req.json<{ text: string; fileIds?: string[]; model?: string }>();
    if (!text?.trim()) throw new Error("Describe the problem first");
    return c.json(opts.runner().createCase(text.trim(), fileIds, model));
  });
  app.get("/cases/:id", (c) => {
    const id = c.req.param("id");
    const row = store.case(id);
    if (!row) return c.json({ error: "not found" }, 404);
    return c.json({ case: { ...row, running: opts.runner().isRunning(id) }, thread: store.thread(id), files: store.files(id).map(({ text: _t, ...f }) => f) });
  });
  app.patch("/cases/:id", async (c) => c.json(store.patchCase(c.req.param("id"), await c.req.json())));
  app.delete("/cases/:id", (c) => {
    store.deleteCase(c.req.param("id"));
    listeners.forEach((l) => l({ type: "state" }));
    return c.json({ ok: true });
  });
  app.post("/cases/:id/messages", async (c) => {
    const { text, fileIds } = await c.req.json<{ text: string; fileIds?: string[] }>();
    return c.json(opts.runner().message(c.req.param("id"), text, fileIds));
  });
  app.post("/cases/:id/rows/:row/answer", async (c) => {
    const { answer, fileIds } = await c.req.json<{ answer: string; fileIds?: string[] }>();
    opts.runner().answer(c.req.param("id"), c.req.param("row"), answer, fileIds);
    return c.json({ ok: true });
  });
  app.post("/cases/:id/rows/:row/decide", async (c) => {
    const { approved, args } = await c.req.json<{ approved: boolean; args?: Record<string, unknown> }>();
    opts.runner().decide(c.req.param("id"), c.req.param("row"), approved, args);
    return c.json({ ok: true });
  });
  app.post("/cases/:id/rows/:row/connected", async (c) => {
    const { connected } = await c.req.json<{ connected: boolean }>();
    opts.runner().connected(c.req.param("id"), c.req.param("row"), connected);
    return c.json({ ok: true });
  });
  app.post("/cases/:id/rows/:row/plan", async (c) => {
    const { approved, plan, note } = await c.req.json<{ approved: boolean; plan?: string; note?: string }>();
    opts.runner().plan(c.req.param("id"), c.req.param("row"), approved, plan, note);
    return c.json({ ok: true });
  });
  app.post("/cases/:id/stop", (c) => c.json({ stopped: opts.runner().stop(c.req.param("id")) }));
  app.post("/cases/:id/send-now", (c) => {
    opts.runner().sendNow(c.req.param("id"));
    return c.json({ ok: true });
  });
  app.post("/cases/:id/rows/:row/handback", (c) => {
    opts.runner().handBack(c.req.param("id"), c.req.param("row"));
    return c.json({ ok: true });
  });

  // Files: upload (multipart), read, raw bytes
  app.post("/files", async (c) => {
    const form = await c.req.formData();
    const caseId = String(form.get("caseId") || "inbox");
    const out = [];
    for (const v of form.getAll("file")) {
      if (typeof v === "string") continue;
      const blocked = uploadBlocked(v.size, store.files(caseId).length + out.length, store.files().reduce((n, f) => n + f.size, 0));
      if (blocked) return c.json({ error: blocked, limit: true }, 413);
      const bytes = Buffer.from(await v.arrayBuffer());
      const { kind, text, needsVision } = await readFile(v.name, bytes);
      const { text: _t, ...row } = store.addFile(caseId, v.name, bytes, { kind, origin: "you", text });
      // Photos (and poor scans) are described by the person's own vision model, in the background.
      if (needsVision) opts.runner().see(row.id);
      out.push(row);
    }
    if (caseId !== "inbox") listeners.forEach((l) => l({ type: "case", caseId }));
    return c.json(out);
  });
  app.get("/files/:id", (c) => {
    const f = store.file(c.req.param("id"));
    if (!f) return c.json({ error: "not found" }, 404);
    return c.json(f);
  });
  app.get("/files/:id/raw", async (c) => {
    const f = store.file(c.req.param("id"));
    if (!f) return c.json({ error: "not found" }, 404);
    await opts.runner().restoreFile(f.id).catch(() => {});
    const abs = store.p(f.path);
    const type = f.kind === "pdf" ? "application/pdf" : f.kind === "image" ? "image/*" : "text/plain; charset=utf-8";
    return new Response(createReadStream(abs) as unknown as ReadableStream, {
      headers: { "content-type": type, "content-length": String(statSync(abs).size), "content-disposition": `inline; filename="${encodeURIComponent(f.name)}"` },
    });
  });

  // The Browser panel: refresh the picture, or type one of your details into the focused field.
  app.post("/cases/:id/browser/refresh", async (c) => {
    await opts.runner().refreshShot(c.req.param("id"));
    return c.json({ ok: true });
  });
  app.post("/cases/:id/browser/fill", async (c) => {
    const { field } = await c.req.json<{ field: "name" | "email" | "phone" | "address" | "pin_code" }>();
    if (!["name", "email", "phone", "address", "pin_code"].includes(field)) throw new Error("Unknown detail");
    await opts.runner().fillDetail(c.req.param("id"), field);
    return c.json({ ok: true });
  });

  app.post("/cases/:id/browser/pointer", async (c) => {
    const { x, y, dy } = await c.req.json<{ x: number; y: number; dy?: number }>();
    if (![x, y].every((n) => typeof n === "number" && Number.isFinite(n)) || (dy !== undefined && (typeof dy !== "number" || !Number.isFinite(dy)))) throw new Error("Bad pointer");
    await opts.runner().browserPointer(c.req.param("id"), { x, y, dy: dy === undefined ? undefined : Math.max(-2000, Math.min(2000, dy)) });
    return c.json({ ok: true });
  });
  app.post("/cases/:id/browser/keys", async (c) => {
    const { text, key } = await c.req.json<{ text?: string; key?: string }>();
    const okKey = key === undefined || /^(Enter|Tab|Backspace|Delete|Escape|Arrow(Up|Down|Left|Right)|Home|End|PageUp|PageDown|Space|(Shift\+)?Tab|(Meta|Control)\+[a-zA-Z])$/.test(key);
    if ((text !== undefined && (typeof text !== "string" || text.length > 500)) || !okKey || (!text && !key)) throw new Error("Bad keys");
    await opts.runner().browserKeys(c.req.param("id"), { text, key });
    return c.json({ ok: true });
  });
  // The live picture of a case's cloud browser, refreshed by the Browser panel while it's open.
  app.get("/cases/:id/browser/frame", async (c) => {
    const p = await opts.runner().liveFrame(c.req.param("id")).catch(() => null);
    if (!p || !existsSync(p)) return c.body(null, 404);
    return new Response(readFileSync(p), { headers: { "content-type": "image/png", "cache-control": "no-store" } });
  });
  // A cloud browser session's recording (HLS); the app's player reads the signed segment links in it.
  app.get("/cases/:id/recording", async (c) => {
    const id = c.req.param("id");
    const row = c.req.query("row") ?? "";
    const text = row ? await opts.runner().recordingPlaylist(id, row).catch(() => null) : null;
    if (!text) return c.body(null, 404);
    const base = `/cases/${encodeURIComponent(id)}/recording/piece?token=${encodeURIComponent(token)}&row=${encodeURIComponent(row)}&n=`;
    const m3u8 = text.replace(/piece:(\d+)/g, (_m, n: string) => `${base}${n}`);
    return new Response(m3u8, { headers: { "content-type": "application/vnd.apple.mpegurl", "cache-control": "no-store" } });
  });
  // A recording's pieces, served from this Mac (fetched ahead and cached; see Runner.recordingPiece).
  app.get("/cases/:id/recording/piece", async (c) => {
    const row = c.req.query("row") ?? "";
    const b = await opts.runner().recordingPiece(c.req.param("id"), row, Number(c.req.query("n"))).catch((e) => (console.error("[recording]", (e as Error).message), null));
    if (!b) return c.body(null, 404);
    return new Response(new Uint8Array(b), { headers: { "content-type": "video/mp4", "cache-control": "private, max-age=86400" } });
  });
  app.get("/cases/:id/shot", (c) => {
    const p = opts.runner().shot(c.req.param("id"));
    if (!existsSync(p)) return c.body(null, 404);
    return new Response(readFileSync(p), { headers: { "content-type": "image/png", "cache-control": "no-store" } });
  });

  // Memory
  app.get("/usage", (c) => {
    // Either ?days=N (ending today) or ?from=YYYY-MM-DD&to=YYYY-MM-DD, at most a year.
    const iso = /^\d{4}-\d{2}-\d{2}$/;
    const from = c.req.query("from");
    const to = c.req.query("to");
    if (from && to && iso.test(from) && iso.test(to)) {
      const [a, b] = from <= to ? [from, to] : [to, from];
      const n = Math.round((Date.parse(b) - Date.parse(a)) / 86_400_000) + 1;
      return c.json({ days: store.usageHistory(Math.min(366, n), b) });
    }
    return c.json({ days: store.usageHistory(Math.min(366, Math.max(1, Number(c.req.query("days") ?? 30)))) });
  });
  // File storage (Backblaze B2 / Cloudflare R2 / S3): test a bucket before saving its key, and status.
  app.post("/storage/test", async (c) => {
    const cfg = await c.req.json();
    try {
      await opts.runner().testStorage(cfg);
      return c.json({ ok: true });
    } catch (e) {
      return c.json({ ok: false, error: e instanceof Error ? e.message : String(e) }, 400);
    }
  });
  app.get("/storage", (c) => c.json(opts.runner().storageStatus()));
  app.post("/storage/sync", async (c) => {
    await opts.runner().syncFiles();
    return c.json(opts.runner().storageStatus());
  });
  app.get("/memory", (c) => c.json({ files: store.memory(), log: store.memoryLog() }));
  app.put("/memory", async (c) => {
    const { path, content } = await c.req.json<{ path: string; content: string }>();
    store.writeMemory(path, content, "user");
    return c.json({ ok: true });
  });
  app.post("/memory/wipe", (c) => {
    store.wipeMemory();
    listeners.forEach((l) => l({ type: "state" }));
    return c.json({ ok: true });
  });
  app.post("/memory/regenerate", (c) => {
    void opts.runner().regenerateMemory();
    return c.json({ ok: true });
  });
  app.delete("/memory", async (c) => {
    store.deleteMemory(c.req.query("path") ?? "");
    return c.json({ ok: true });
  });

  // Apps via Composio
  app.get("/apps", async (c) => c.json(await opts.runner().connections()));
  app.post("/apps/:toolkit/connect", async (c) => c.json(await opts.runner().connect(c.req.param("toolkit"))));
  app.delete("/apps/:id", async (c) => {
    await opts.runner().disconnect(c.req.param("id"));
    return c.json({ ok: true });
  });

  // Live updates
  app.get("/events", (c) =>
    streamSSE(c, async (stream) => {
      const l: Listener = (e) => void stream.writeSSE({ data: JSON.stringify(e) });
      listeners.add(l);
      const ping = setInterval(() => void stream.writeSSE({ event: "ping", data: "" }), 20_000);
      await new Promise<void>((resolve) => stream.onAbort(() => resolve()));
      clearInterval(ping);
      listeners.delete(l);
    }),
  );

  return app;
}
