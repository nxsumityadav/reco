/**
 * Reco 24/7 over plain HTTP, for hosts that run a function per request (Vercel), woken by
 * Supabase's pg_cron:
 *
 *   POST /tick   every 5 minutes, only when a case may be due: claim due cases, then start one
 *                /case call per claim, so each check gets its own function and time limit
 *   POST /case   one claimed case: answers 202 at once and keeps running in the background
 *   POST /session  {userId}: the person's Mac is off and Telegram or brand mail needs Reco (from
 *                the tick, or straight from the reco-telegram webhook)
 *
 * Both need `Authorization: Bearer <RECO_CLOUD_RUNNER_SECRET>`.
 */
import { timingSafeEqual } from "node:crypto";
import type { WorkerDb } from "./db";
import { runSession } from "./session";
import { chaseTick, runClaimedCase, type Claim, type RunDeps } from "./worker";

export interface HttpDeps {
  secret: string;
  worker: () => WorkerDb;
  /** Everything a run needs except the database. */
  run: () => Omit<RunDeps, "db">;
  /** Start one case's run (a POST to /case on this host). Resolves once the run has started. */
  dispatch: (claim: Claim) => Promise<void>;
  /** Start one person's session (a POST to /session on this host). */
  dispatchSession?: (userId: string) => Promise<void>;
  /** Keep work going after the response is sent (Vercel's waitUntil). */
  defer: (work: Promise<unknown>) => void;
}

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

/** Constant-time check of the bearer token. */
export function authorized(req: Request, secret: string) {
  if (secret.length < 32) return false; // never run with a missing or weak secret
  const got = Buffer.from(req.headers.get("authorization")?.replace(/^Bearer\s+/i, "") ?? "");
  const want = Buffer.from(secret);
  return got.length === want.length && timingSafeEqual(got, want);
}

export async function handleTick(req: Request, d: HttpDeps): Promise<Response> {
  if (req.method !== "POST") return json({ error: "Not found" }, 404);
  if (!authorized(req, d.secret)) return json({ error: "Unauthorized" }, 401);
  const worker = d.worker();
  const { candidates, claimed } = await chaseTick(worker);
  let started = 0;
  for (const c of claimed) {
    try {
      await d.dispatch(c);
      started++;
    } catch (e) {
      // Couldn't start it: let go of the lease so the next tick can try again.
      await worker.finish(c.run, "failed", `Couldn't start the run: ${e instanceof Error ? e.message : String(e)}`).catch(() => {});
    }
  }
  // Telegram waiting or brand mail to watch for people whose Mac is off: one session each.
  let sessions = 0;
  if (d.dispatchSession) {
    for (const t of await worker.sessionTargets().catch(() => [])) {
      await d.dispatchSession(t.userId).then(() => sessions++).catch(() => {});
    }
  }
  return json({ candidates, claimed: claimed.length, started, sessions });
}

export async function handleSession(req: Request, d: HttpDeps): Promise<Response> {
  if (req.method !== "POST") return json({ error: "Not found" }, 404);
  if (!authorized(req, d.secret)) return json({ error: "Unauthorized" }, 401);
  const b = (await req.json().catch(() => null)) as { userId?: unknown } | null;
  const userId = typeof b?.userId === "string" && /^[0-9a-f-]{36}$/i.test(b.userId) ? b.userId : null;
  if (!userId) return json({ error: "Bad request" }, 400);
  d.defer(runSession(userId, { ...d.run(), db: d.worker() }));
  return json({ started: true }, 202);
}

export async function handleCase(req: Request, d: HttpDeps): Promise<Response> {
  if (req.method !== "POST") return json({ error: "Not found" }, 404);
  if (!authorized(req, d.secret)) return json({ error: "Unauthorized" }, 401);
  const c = (await req.json().catch(() => null)) as Partial<Claim> | null;
  if (!c || typeof c.userId !== "string" || typeof c.caseId !== "string" || typeof c.run !== "string" || typeof c.rev !== "number") {
    return json({ error: "Bad claim" }, 400);
  }
  const claim: Claim = { userId: c.userId, caseId: c.caseId, run: c.run, rev: c.rev };
  d.defer(runClaimedCase(claim, { ...d.run(), db: d.worker() }));
  return json({ started: claim.run }, 202);
}
