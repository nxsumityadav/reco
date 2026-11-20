// Reco Cloud: Reco's own AI key, behind sign-in and a daily allowance.
//
// The desktop app (signed in with Supabase) calls this function as an OpenAI-compatible endpoint:
//   POST /functions/v1/reco-cloud/v1/chat/completions   Authorization: Bearer <user's access token>
// It checks who's calling, refuses when today's ₹ allowance is spent, forwards to Sarvam with Reco's
// key (which never leaves Supabase), streams the answer back, and records the tokens and ₹.
//
// Sarvam is paid, so every request passes hard limits first: the person's daily ₹ allowance, a
// per-person and a service-wide requests-per-minute cap, and a service-wide ₹ cap per day. The
// model is always Reco's (GLM 5.3 Flash: text and photos), whatever the app asks for, and answers
// are capped in length.
//
// Secrets (supabase secrets set …): RECO_SARVAM_API_KEY, RECO_SARVAM_MODELS, RECO_FREE_MONTHLY_INR,
// RECO_UNLIMITED_EMAILS, and optionally RECO_USER_RPM, RECO_GLOBAL_RPM, RECO_GLOBAL_DAILY_INR,
// RECO_MAX_OUTPUT_TOKENS, RECO_REASONING. SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are provided.
//
// Reco 24/7: the Trigger.dev worker (apps/cloud) runs cases while the person's Mac is off. It has no
// session of theirs, so it calls with RECO_CLOUD_RUNNER_SECRET as the bearer and the person's id in
// `x-reco-user`. Everything else is the same: their daily allowance, the per-minute caps, the model.
import { createClient } from "jsr:@supabase/supabase-js@2";

const env = (k: string, d = "") => Deno.env.get(k) ?? d;
const MODEL = env("RECO_SARVAM_MODELS", "glm5.3-flash").split(",")[0].trim() || "glm5.3-flash";
const num = (k: string, d: number) => (Number.isFinite(Number(Deno.env.get(k))) && Deno.env.get(k) ? Number(Deno.env.get(k)) : d);
const USER_RPM = num("RECO_USER_RPM", 20); // one person, requests a minute
const GLOBAL_RPM = num("RECO_GLOBAL_RPM", 45); // everyone together; Sarvam allows 50 on pay-as-you-go
const GLOBAL_DAILY_INR = num("RECO_GLOBAL_DAILY_INR", 300); // the most Reco Cloud may spend in a day
const MAX_OUTPUT = num("RECO_MAX_OUTPUT_TOKENS", 4096);
const REASONING = env("RECO_REASONING", "low"); // low | high | max
const MAX_BODY = 1_500_000; // bytes: a long case with a couple of photos fits; a runaway context doesn't
const DAILY_INR = Number(env("RECO_FREE_MONTHLY_INR", "100")) / 30;
const UNLIMITED = env("RECO_UNLIMITED_EMAILS").split(",").map((e) => e.trim().toLowerCase()).filter(Boolean);

// ₹ per 1M tokens (input, cached, output): Sarvam's published prices.
const PRICES: Record<string, [number, number, number]> = {
  "glm5.3": [126, 20, 390],
  "glm5.3-flash": [13.5, 2.5, 45],
  gemma4: [35, 10, 90],
  "deepseekv4.1-flash-1017": [14, 0.25, 55],
  "deepseekv4-pro": [115, 4, 350],
};
const cost = (model: string, input: number, cached: number, output: number) => {
  const p = PRICES[model];
  if (!p) return 0;
  const c = Math.min(cached, input);
  return ((input - c) * p[0] + c * p[1] + output * p[2]) / 1_000_000;
};
const sarvamBase = (model: string) => (model.startsWith("sarvam-105b") ? "https://api.sarvam.ai/v1" : "https://api.sarvam.ai/v2");

// The new-style secret key (sb_secret_…) if set as RECO_SUPABASE_SECRET_KEY, else the legacy service key Supabase provides.
const admin = createClient(env("SUPABASE_URL"), env("RECO_SUPABASE_SECRET_KEY") || env("SUPABASE_SERVICE_ROLE_KEY"), { auth: { persistSession: false } });
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
const today = () => new Date(Date.now() + 5.5 * 3600_000).toISOString().slice(0, 10); // India's date

async function record(userId: string, model: string, u: { prompt_tokens?: number; completion_tokens?: number; prompt_tokens_details?: { cached_tokens?: number } }) {
  const input = u.prompt_tokens ?? 0;
  const cached = u.prompt_tokens_details?.cached_tokens ?? 0;
  const output = u.completion_tokens ?? 0;
  await admin.rpc("record_cloud_usage", { p_user: userId, p_input: input, p_cached: cached, p_output: output, p_inr: cost(model, input, cached, output) });
}

const RUNNER_SECRET = env("RECO_CLOUD_RUNNER_SECRET");

/** Constant-time string compare, so the runner secret can't be guessed byte by byte. */
function same(a: string, b: string) {
  const x = new TextEncoder().encode(a);
  const y = new TextEncoder().encode(b);
  let d = x.length ^ y.length;
  for (let i = 0; i < Math.max(x.length, y.length); i++) d |= (x[i] ?? 0) ^ (y[i] ?? 0);
  return d === 0;
}

async function caller(token: string, actingFor: string | null) {
  if (RUNNER_SECRET.length >= 32 && same(token, RUNNER_SECRET)) {
    if (!actingFor || !/^[0-9a-f-]{36}$/i.test(actingFor)) return null;
    const { data } = await admin.auth.admin.getUserById(actingFor);
    return data.user ?? null;
  }
  const { data } = await admin.auth.getUser(token);
  return data.user ?? null;
}

Deno.serve(async (req) => {
  const url = new URL(req.url);
  if (req.method !== "POST" || !url.pathname.endsWith("/v1/chat/completions")) return json({ error: "Not found" }, 404);

  // Who is calling: a signed-in Reco user, or the 24/7 worker acting for one.
  const token = req.headers.get("authorization")?.replace(/^Bearer\s+/i, "");
  const user = token ? await caller(token, req.headers.get("x-reco-user")) : null;
  if (!user) return json({ error: { message: "Sign in to Reco to use Reco Cloud." } }, 401);

  const busy = (message: string) => json({ error: { message } }, 429);
  const unlimited = UNLIMITED.includes((user.email ?? "").toLowerCase());

  // Speed limits: this person, then everyone together (kept under Sarvam's own limit).
  const hit = async (bucket: string, limit: number) => (await admin.rpc("cloud_rate_hit", { p_bucket: bucket, p_limit: limit })).data !== false;
  if (!unlimited && !(await hit(user.id, USER_RPM))) return busy("You're going a little fast for Reco Cloud. Reco will pick this up again in a minute.");
  if (!(await hit("all", GLOBAL_RPM))) return busy("Reco Cloud is busy right now. Reco will try again in a minute.");

  // The service-wide budget for today.
  const { data: spentAll } = await admin.rpc("cloud_spent_today");
  if (Number(spentAll ?? 0) >= GLOBAL_DAILY_INR) {
    return busy("Reco Cloud has reached today's limit. It resets at midnight, or add your own key in Settings → Models.");
  }

  // This person's allowance for today.
  if (!unlimited) {
    const { data: row } = await admin.from("cloud_usage").select("inr").eq("user_id", user.id).eq("day", today()).maybeSingle();
    if ((row?.inr ?? 0) >= DAILY_INR) {
      return json({ error: { message: `Today's free Reco Cloud allowance (₹${DAILY_INR.toFixed(2)}) is used up. It resets at midnight, or add your own key in Settings → Models.` } }, 429);
    }
  }

  const raw = await req.text();
  if (raw.length > MAX_BODY) return json({ error: { message: "This conversation is too long for one request. Reco will shorten it and try again." } }, 413);
  let body: Record<string, unknown>;
  try {
    body = JSON.parse(raw);
  } catch {
    return json({ error: { message: "Bad request" } }, 400);
  }
  // Always Reco's model, a capped answer length and light reasoning, whatever the app sent.
  const model = MODEL;
  body.model = model;
  body.max_tokens = Math.min(Number(body.max_tokens) || MAX_OUTPUT, MAX_OUTPUT);
  delete body.max_completion_tokens;
  if (REASONING) body.reasoning_effort = REASONING;
  body.n = 1;
  if (body.stream) body.stream_options = { ...((body.stream_options as object) ?? {}), include_usage: true };

  const key = env("RECO_SARVAM_API_KEY");
  const upstream = await fetch(`${sarvamBase(model)}/chat/completions`, {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${key}`, "api-subscription-key": key },
    body: JSON.stringify(body),
  });

  if (!body.stream || !upstream.body) {
    const data = await upstream.json();
    if (upstream.ok && data.usage) await record(user.id, model, data.usage);
    if (upstream.status === 429) return busy("Reco Cloud is busy right now. Reco will try again in a minute.");
    return json(data, upstream.status);
  }

  // Stream through unchanged, reading the final usage chunk on the way.
  let usage: Record<string, unknown> | null = null;
  let buf = "";
  const dec = new TextDecoder();
  const tap = new TransformStream<Uint8Array, Uint8Array>({
    transform(chunk, ctl) {
      ctl.enqueue(chunk);
      buf += dec.decode(chunk, { stream: true });
      const lines = buf.split("\n");
      buf = lines.pop() ?? "";
      for (const l of lines) {
        if (!l.startsWith("data: ") || l === "data: [DONE]") continue;
        try {
          const d = JSON.parse(l.slice(6));
          if (d.usage) usage = d.usage;
        } catch {
          /* partial line */
        }
      }
    },
    async flush() {
      if (usage) await record(user.id, model, usage);
    },
  });
  return new Response(upstream.body.pipeThrough(tap), { status: upstream.status, headers: { "content-type": "text/event-stream", "cache-control": "no-cache" } });
});
