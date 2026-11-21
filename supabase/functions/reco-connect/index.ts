// Reco Cloud connectors: Reco's own Composio, TinyFish and file-storage keys, for signed-in people.
// The keys stay here; the app only ever holds the person's own session token.
//
//   GET  /reco-connect/search?q=…               web search (TinyFish)
//   *    /reco-connect/composio/api/v3/…        Composio, pinned to this person's own user
//   POST /reco-connect/files/sign {op, path}    a short-lived URL to put/get/delete one file
//                                               under users/<their id>/ in Reco's bucket
//
//   POST /reco-connect/browser/session|release  a Steel cloud browser (session link only, never the key)
//   POST /reco-connect/browser/recording         that session's recording, for the person who ran it
//
// Every route is rate-limited per person. Secrets: RECO_COMPOSIO_API_KEY, RECO_TINYFISH_API_KEY, RECO_STEEL_API_KEY,
// RECO_STORAGE_ENDPOINT, RECO_STORAGE_BUCKET, RECO_STORAGE_KEY_ID, RECO_STORAGE_SECRET,
// RECO_SUPABASE_SECRET_KEY (optional). SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are provided.
import { createClient } from "jsr:@supabase/supabase-js@2";
import { AwsClient } from "npm:aws4fetch@1.0.20";
import { accountIdOf, allowed, fileKey, pinBody, pinList, pinQuery } from "./rules.ts";

const env = (k: string, d = "") => Deno.env.get(k) ?? d;
const admin = createClient(env("SUPABASE_URL"), env("RECO_SUPABASE_SECRET_KEY") || env("SUPABASE_SERVICE_ROLE_KEY"), { auth: { persistSession: false } });
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
const COMPOSIO = "https://backend.composio.dev";
const MAX_BODY = 2_000_000;
const BROWSER_MAX_MS = 30 * 60_000;

const storage = env("RECO_STORAGE_KEY_ID")
  ? {
      aws: new AwsClient({
        accessKeyId: env("RECO_STORAGE_KEY_ID"),
        secretAccessKey: env("RECO_STORAGE_SECRET"),
        service: "s3",
        region: env("RECO_STORAGE_ENDPOINT").match(/s3\.([a-z0-9-]+)\.backblazeb2\.com/)?.[1] ?? "auto",
      }),
      base: `${env("RECO_STORAGE_ENDPOINT").replace(/\/$/, "")}/${env("RECO_STORAGE_BUCKET")}`,
    }
  : null;

/** A short key tying a Steel session to the person who started it (HMAC of both). */
async function recKey(sessionId: string, uid: string) {
  const secret = env("RECO_CLOUD_RUNNER_SECRET") || env("SUPABASE_SERVICE_ROLE_KEY");
  const k = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = new Uint8Array(await crypto.subtle.sign("HMAC", k, new TextEncoder().encode(`${sessionId}:${uid}`)));
  return Array.from(sig.slice(0, 16), (b) => b.toString(16).padStart(2, "0")).join("");
}

async function hit(bucket: string, limit: number) {
  const { data } = await admin.rpc("cloud_rate_hit", { p_bucket: bucket, p_limit: limit });
  return data !== false;
}

Deno.serve(async (req) => {
  const url = new URL(req.url);
  const path = url.pathname.replace(/^.*?\/reco-connect/, "") || "/";

  // The Composio SDK sends its key as x-api-key; Reco puts the person's session token there.
  const token = req.headers.get("x-api-key") || req.headers.get("authorization")?.replace(/^Bearer\s+/i, "");
  const { data: who } = token ? await admin.auth.getUser(token) : { data: { user: null } };
  const uid = who.user?.id;
  if (!uid) return json({ error: { message: "Sign in to Reco to use Reco Cloud." } }, 401);

  // Web search.
  if (path === "/search" && req.method === "GET") {
    if (!(await hit(`search:${uid}`, 20))) return json({ error: { message: "Too many searches. Try again in a minute." } }, 429);
    const q = url.searchParams.get("q")?.slice(0, 400) ?? "";
    if (!q.trim()) return json({ results: [] });
    const r = await fetch(`https://api.search.tinyfish.ai?query=${encodeURIComponent(q)}`, { headers: { "X-API-Key": env("RECO_TINYFISH_API_KEY") } });
    return new Response(r.body, { status: r.status, headers: { "content-type": "application/json" } });
  }

  // Files: a signed URL for one object in this person's folder, valid for 10 minutes.
  if (path === "/files/sign" && req.method === "POST") {
    if (!storage) return json({ error: { message: "Reco Cloud storage isn't set up." } }, 503);
    if (!(await hit(`files:${uid}`, 60))) return json({ error: { message: "Too many file requests. Try again in a minute." } }, 429);
    const { op, path: p } = (await req.json().catch(() => ({}))) as { op?: string; path?: string };
    const method = op === "put" ? "PUT" : op === "get" ? "GET" : op === "delete" ? "DELETE" : null;
    const key = fileKey(uid, String(p ?? ""));
    if (!method || !key) return json({ error: { message: "Bad file request" } }, 400);
    const target = `${storage.base}/${key.split("/").map(encodeURIComponent).join("/")}?X-Amz-Expires=600`;
    const signed = await storage.aws.sign(new Request(target, { method }), { aws: { signQuery: true } });
    return json({ url: signed.url, method });
  }

  // Cloud browser (Steel): a session started with Reco's key; the app gets only the session's own
  // short-lived connect link. Sessions end by themselves after 30 minutes, or 6 idle.
  if (path === "/browser/session" && req.method === "POST") {
    if (!(await hit(`browser:${uid}`, 3))) return json({ error: { message: "Too many cloud browsers at once. Try again in a minute." } }, 429);
    const r = await fetch("https://api.steel.dev/v1/sessions", {
      method: "POST",
      headers: { "steel-api-key": env("RECO_STEEL_API_KEY"), "content-type": "application/json" },
      // The app releases a browser once Reco is done with it; these are Steel's own backstops:
      // 30 minutes at most, or 6 minutes with nothing happening in it.
      body: JSON.stringify({ timeout: BROWSER_MAX_MS, inactivityTimeout: 6 * 60_000 }),
    });
    const s = (await r.json().catch(() => ({}))) as { id?: string; websocketUrl?: string; debugUrl?: string };
    if (!r.ok || !s.id || !s.websocketUrl || /apiKey=/.test(s.websocketUrl)) return json({ error: { message: "Couldn't start a cloud browser" } }, 502);
    // debugUrl: Steel's live view (watch or take control); it carries its own viewer token.
    // recKey: proves later that this session's recording belongs to this person.
    return json({ id: s.id, websocketUrl: s.websocketUrl, debugUrl: s.debugUrl ?? null, recKey: await recKey(s.id, uid), timeout: BROWSER_MAX_MS });
  }
  if (path === "/browser/recording" && req.method === "POST") {
    const { id, key } = (await req.json().catch(() => ({}))) as { id?: string; key?: string };
    if (!id || !key || key !== (await recKey(id, uid))) return json({ error: { message: "Not found" } }, 404);
    const r = await fetch(`https://api.steel.dev/v1/sessions/${id}/hls`, { headers: { "steel-api-key": env("RECO_STEEL_API_KEY") } });
    if (!r.ok) return json({ error: { message: r.status === 404 ? "The recording isn't ready yet" : "Couldn't get the recording" } }, r.status === 404 ? 404 : 502);
    return new Response(await r.text(), { headers: { "content-type": "application/vnd.apple.mpegurl" } });
  }
  if (path === "/browser/release" && req.method === "POST") {
    const { id } = (await req.json().catch(() => ({}))) as { id?: string };
    if (!id || !/^[0-9a-f-]{36}$/.test(id)) return json({ error: { message: "Bad session" } }, 400);
    await fetch(`https://api.steel.dev/v1/sessions/${id}/release`, { method: "POST", headers: { "steel-api-key": env("RECO_STEEL_API_KEY"), "content-type": "application/json" }, body: "{}" });
    return json({ ok: true });
  }

  // Composio, pinned to this person.
  if (path.startsWith("/composio/")) {
    const api = path.slice("/composio".length);
    if (!allowed(req.method, api)) return json({ error: { message: "Not available through Reco Cloud" } }, 403);
    if (!(await hit(`apps:${uid}`, 60))) return json({ error: { message: "Too many app actions. Try again in a minute." } }, 429);
    const headers = { "x-api-key": env("RECO_COMPOSIO_API_KEY"), "content-type": "application/json" };

    // A call about one connected account: only if it's this person's.
    const account = accountIdOf(api);
    if (account) {
      const r = await fetch(`${COMPOSIO}/api/v3/connected_accounts/${account}`, { headers });
      const a = (await r.json().catch(() => ({}))) as { user_id?: string };
      if (!r.ok || a.user_id !== uid) return json({ error: { message: "Not found" } }, 404);
    }

    let body: string | undefined;
    if (req.method !== "GET" && req.method !== "DELETE") {
      const raw = await req.text();
      if (raw.length > MAX_BODY) return json({ error: { message: "Request too large" } }, 413);
      body = raw ? JSON.stringify(pinBody(api, JSON.parse(raw), uid)) : undefined;
    }
    const q = pinList(api, pinQuery(url.searchParams, uid), uid);
    const r = await fetch(`${COMPOSIO}${api}${q.size ? `?${q}` : ""}`, { method: req.method, headers, body });
    return new Response(r.body, { status: r.status, headers: { "content-type": r.headers.get("content-type") ?? "application/json" } });
  }

  return json({ error: "Not found" }, 404);
});
