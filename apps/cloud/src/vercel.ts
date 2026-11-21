/**
 * Reco 24/7 on Vercel (free plan), woken by Supabase pg_cron every 5 minutes:
 *
 *   POST /api/tick   claim due cases whose Mac is off, start one /api/case per claim
 *   POST /api/case   run one case (answers at once, keeps going with waitUntil, up to 5 minutes)
 *   POST /api/session  a person's Telegram and brand mail while their Mac is off (from the tick
 *                    or the reco-telegram webhook)
 *
 * The logic is apps/runner/src/cloud (tested there). When a case needs a website, the browser is a
 * Steel session (RECO_STEEL_API_KEY), driven over CDP and released when the run ends.
 * Env (Vercel → Settings → Environment Variables): SUPABASE_URL, SUPABASE_SECRET_KEY,
 * RECO_CLOUD_RUNNER_SECRET, RECO_COMPOSIO_API_KEY, RECO_TINYFISH_API_KEY, RECO_STEEL_API_KEY.
 */
import type { IncomingMessage, ServerResponse } from "node:http";
import { waitUntil } from "@vercel/functions";
import { restWorkerDb } from "@reco/runner/src/cloud/db";
import { authorized, handleCase, handleSession, handleTick, type HttpDeps } from "@reco/runner/src/cloud/http";
import { steelBrowsers, steelStatus } from "@reco/runner/src/cloud/steel";

const env = (k: string) => process.env[k] ?? "";

/** One check may use this much of the function's 300 seconds; the rest is for saving the result. */
const RUN_MS = Number(env("RECO_CLOUD_RUN_SECONDS") || 240) * 1000;

function deps(origin: string): HttpDeps {
  const supabase = env("SUPABASE_URL").replace(/\/$/, "");
  const secret = env("RECO_CLOUD_RUNNER_SECRET");
  return {
    secret,
    worker: () => restWorkerDb({ url: supabase, apikey: env("SUPABASE_SECRET_KEY"), token: env("SUPABASE_SECRET_KEY") }),
    run: () => {
      // One Steel factory per run: sessions start only if the case opens a page, and all are released after.
      const steel = env("RECO_STEEL_API_KEY") ? steelBrowsers(env("RECO_STEEL_API_KEY")) : null;
      return {
      keys: {
        cloudUrl: `${supabase}/functions/v1/reco-cloud/v1`,
        runnerSecret: secret,
        composio: env("RECO_COMPOSIO_API_KEY") || undefined,
        tinyfish: env("RECO_TINYFISH_API_KEY") || undefined,
      },
      browser: steel ? (caseId, onPage) => steel.open(caseId, onPage) : null,
      cleanup: async () => {
        await steel?.releaseAll();
        if (steel?.sessions().length) console.log(JSON.stringify({ msg: "steel released", sessions: steel.sessions().length }));
      },
      timeoutMs: RUN_MS,
      log: (msg, data) => console.log(JSON.stringify({ msg, ...data })),
      };
    },
    dispatch: async (claim) => {
      const res = await fetch(`${env("RECO_CLOUD_BASE_URL") || origin}/api/case`, {
        method: "POST",
        headers: { authorization: `Bearer ${secret}`, "content-type": "application/json" },
        body: JSON.stringify(claim),
        signal: AbortSignal.timeout(20_000),
      });
      if (res.status !== 202) throw new Error(`/api/case answered ${res.status}`);
    },
    dispatchSession: async (userId) => {
      const res = await fetch(`${env("RECO_CLOUD_BASE_URL") || origin}/api/session`, {
        method: "POST",
        headers: { authorization: `Bearer ${secret}`, "content-type": "application/json" },
        body: JSON.stringify({ userId }),
        signal: AbortSignal.timeout(20_000),
      });
      if (res.status !== 202) throw new Error(`/api/session answered ${res.status}`);
    },
    defer: (work) => waitUntil(work),
  };
}

/** Vercel's Node handler (req, res) around a web-standard handler. */
function node(handle: (req: Request, d: HttpDeps) => Promise<Response>) {
  return async (req: IncomingMessage, res: ServerResponse) => {
    const origin = `https://${req.headers["x-forwarded-host"] ?? req.headers.host}`;
    const chunks: Buffer[] = [];
    for await (const c of req) chunks.push(c as Buffer);
    const request = new Request(new URL(req.url ?? "/", origin), {
      method: req.method,
      headers: Object.entries(req.headers).flatMap(([k, v]) => (typeof v === "string" ? [[k, v] as [string, string]] : [])),
      body: req.method === "GET" || req.method === "HEAD" ? undefined : Buffer.concat(chunks),
    });
    try {
      const out = await handle(request, deps(origin));
      res.writeHead(out.status, Object.fromEntries(out.headers));
      res.end(await out.text());
    } catch (e) {
      console.error(e);
      res.writeHead(500, { "content-type": "application/json" });
      res.end(JSON.stringify({ error: e instanceof Error ? e.message : String(e) }));
    }
  };
}

export const tick = node(handleTick);
export const runCase = node(handleCase);
export const session = node(handleSession);

/**
 * POST /api/steel-check (runner secret): opens a harmless public page through Steel from here and
 * reports what came back and whether the session was released. Proves the cloud browser works.
 */
export const steelCheck = node(async (req) => {
  const j = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { "content-type": "application/json" } });
  if (req.method !== "POST" || !authorized(req, env("RECO_CLOUD_RUNNER_SECRET"))) return j({ error: "Unauthorized" }, 401);
  const key = env("RECO_STEEL_API_KEY");
  if (!key) return j({ error: "RECO_STEEL_API_KEY is not set" }, 500);
  const steel = steelBrowsers(key);
  const t0 = Date.now();
  try {
    const snap = await steel.open("steel-check", () => {}).open("https://consumerhelpline.gov.in/");
    return j({ ok: true, title: snap.split("\n")[0], refs: (snap.match(/\[ref=e\d+\]/g) ?? []).length, secs: (Date.now() - t0) / 1000 });
  } catch (e) {
    return j({ ok: false, error: e instanceof Error ? e.message.slice(0, 300) : String(e) }, 502);
  } finally {
    await steel.releaseAll();
    for (const id of steel.sessions()) console.log(JSON.stringify({ msg: "steel-check", session: id.slice(0, 8), status: await steelStatus(key, id).catch(() => null) }));
  }
});
