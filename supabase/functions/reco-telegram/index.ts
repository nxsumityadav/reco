// Reco in Telegram, around the clock.
//
// Telegram allows one receiver per bot, so for a signed-in person the bot talks to this function
// (a webhook) instead of the Mac polling it. Every update is queued in cloud_telegram_updates:
//   - Mac on: the Mac's runner reads the queue every few seconds and handles it as before.
//   - Mac off: this function wakes a cloud session on the Reco worker (Vercel), which runs the same
//     Telegram bridge and agent against the cloud copy. Files wait for the Mac (the person's files
//     never live on Reco's servers); the person is told so straight away.
//
//   POST /reco-telegram/register    {token, state?}  person's session → saves the bot, sets the webhook
//   POST /reco-telegram/unregister                    person's session → removes the webhook and token
//   POST /reco-telegram/hook        (Telegram)        X-Telegram-Bot-Api-Secret-Token identifies the person
//
// Deploy with "Verify JWT" OFF: Telegram can't send a Supabase token. Each route checks its caller.
// Secrets: RECO_CLOUD_WORKER_URL (https://reco-cloud.vercel.app), RECO_CLOUD_RUNNER_SECRET.
import { createClient } from "jsr:@supabase/supabase-js@2";

const env = (k: string, d = "") => Deno.env.get(k) ?? d;
const SUPABASE_URL = env("SUPABASE_URL");
const admin = createClient(SUPABASE_URL, env("RECO_SUPABASE_SECRET_KEY") || env("SUPABASE_SERVICE_ROLE_KEY"), { auth: { persistSession: false } });
const WORKER = env("RECO_CLOUD_WORKER_URL").replace(/\/$/, "");
const RUNNER_SECRET = env("RECO_CLOUD_RUNNER_SECRET");
const MAC_STALE_MS = 10 * 60_000;

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
const tg = async (token: string, method: string, body: Record<string, unknown> = {}) => {
  const r = await fetch(`https://api.telegram.org/bot${token}/${method}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  const d = await r.json().catch(() => ({}));
  if (!d.ok) throw new Error(d.description ?? `Telegram ${r.status}`);
  return d.result;
};

async function signedIn(req: Request) {
  const token = req.headers.get("authorization")?.replace(/^Bearer\s+/i, "");
  if (!token) return null;
  const { data } = await admin.auth.getUser(token);
  return data.user ?? null;
}

Deno.serve(async (req) => {
  if (req.method !== "POST") return json({ error: "Not found" }, 404);
  const path = new URL(req.url).pathname.replace(/^.*\/reco-telegram/, "") || "/";

  // ── Telegram → us ──────────────────────────────────────────────────────────────────────────────
  if (path === "/hook") {
    const secret = req.headers.get("x-telegram-bot-api-secret-token") ?? "";
    if (secret.length < 32) return json({ ok: true }); // not from our webhook: say nothing
    const { data: who } = await admin.from("cloud_telegram").select("user_id, chat_id").eq("hook_secret", secret).maybeSingle();
    if (!who) return json({ ok: true });
    const update = await req.json().catch(() => null);
    if (!update || typeof update.update_id !== "number") return json({ ok: true });
    const msg = update.message;
    const hasFile = !!(msg?.document || msg?.photo?.length);
    await admin.from("cloud_telegram_updates").upsert(
      { user_id: who.user_id, update_id: update.update_id, data: update, has_file: hasFile },
      { onConflict: "user_id,update_id", ignoreDuplicates: true },
    );

    // Is the Mac there to handle it? If not, wake a cloud session (or, for a file, explain).
    const { data: acc } = await admin.from("cloud_accounts").select("mac_seen_at, settings").eq("user_id", who.user_id).maybeSingle();
    const macOn = acc?.mac_seen_at && Date.now() - Date.parse(acc.mac_seen_at) < MAC_STALE_MS;
    if (!macOn) {
      const work = (async () => {
        if (hasFile && msg?.chat?.id === who.chat_id) {
          const { data: token } = await admin.rpc("cloud_telegram_token", { p_user: who.user_id });
          if (token) await tg(token, "sendMessage", { chat_id: msg.chat.id, text: "Got your file. Your Mac is off right now, so Reco will add it to the case as soon as the Mac is back on (your files stay on your Mac)." }).catch(() => {});
        } else if (WORKER && RUNNER_SECRET && acc?.settings?.modelsMode === "cloud") {
          await fetch(`${WORKER}/api/session`, {
            method: "POST",
            headers: { authorization: `Bearer ${RUNNER_SECRET}`, "content-type": "application/json" },
            body: JSON.stringify({ userId: who.user_id, reason: "telegram" }),
            signal: AbortSignal.timeout(20_000),
          }).catch(() => {});
        }
      })();
      // Answer Telegram at once; finish waking the worker in the background.
      (globalThis as { EdgeRuntime?: { waitUntil(p: Promise<unknown>): void } }).EdgeRuntime?.waitUntil(work);
    }
    return json({ ok: true });
  }

  // ── The app → us ───────────────────────────────────────────────────────────────────────────────
  const user = await signedIn(req);
  if (!user) return json({ error: { message: "Sign in to Reco first." } }, 401);

  if (path === "/register") {
    const body = await req.json().catch(() => ({}));
    const token = String(body.token ?? "").trim();
    if (!/^\d{5,}:[\w-]{30,}$/.test(token)) return json({ error: { message: "That doesn't look like a bot token from @BotFather." } }, 400);
    let bot: { username?: string };
    try {
      bot = await tg(token, "getMe");
    } catch {
      return json({ error: { message: "Telegram didn't accept that bot token." } }, 400);
    }
    const state = body.state && typeof body.state === "object" ? body.state : {};
    const { data: hook, error } = await admin.rpc("cloud_telegram_save", { p_user: user.id, p_token: token, p_bot: bot.username ?? null, p_state: state });
    if (error || !hook) return json({ error: { message: error?.message ?? "Couldn't save the bot." } }, 500);
    await tg(token, "setWebhook", {
      url: `${SUPABASE_URL}/functions/v1/reco-telegram/hook`,
      secret_token: hook,
      allowed_updates: ["message", "callback_query"],
      drop_pending_updates: false,
    });
    return json({ ok: true, bot: bot.username ?? null });
  }

  if (path === "/unregister") {
    const { data: token } = await admin.rpc("cloud_telegram_token", { p_user: user.id });
    if (token) await tg(token, "deleteWebhook").catch(() => {});
    await admin.rpc("cloud_telegram_forget", { p_user: user.id });
    return json({ ok: true });
  }

  return json({ error: "Not found" }, 404);
});
