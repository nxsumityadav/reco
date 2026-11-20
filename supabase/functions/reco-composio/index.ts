// Reco Cloud connectors: Reco's own Composio account, for signed-in people.
//
// The Mac (Reco Cloud keys on) connects Gmail, Reddit, LinkedIn… through here, under the person's
// Supabase user id, and runs those apps' actions through here too, so Reco's Composio key never
// ships in the app. The 24/7 worker (apps/cloud) uses the same key and the same user id directly,
// so a Gmail connected on the Mac is the Gmail the cloud reads while the Mac is off.
//
//   POST   /reco-composio/authorize        {toolkit}            → {id, redirectUrl}
//   GET    /reco-composio/connections                           → [{id, toolkit, status}]
//   DELETE /reco-composio/connections/:id
//   POST   /reco-composio/tools            {slugs: [...]}       → [{slug, description, input}]
//   POST   /reco-composio/execute          {slug, arguments}    → the action's result
//
// Policy (approvals, recipients, daily send caps) runs in the agent before any execute; this
// function only lets an action through if it's one Reco uses, for the caller's own accounts.
// Secrets: RECO_COMPOSIO_API_KEY, optional RECO_COMPOSIO_RPM (default 60).
import { createClient } from "jsr:@supabase/supabase-js@2";
import { Composio } from "npm:@composio/core@0.30.0";

const env = (k: string, d = "") => Deno.env.get(k) ?? d;
const admin = createClient(env("SUPABASE_URL"), env("RECO_SUPABASE_SECRET_KEY") || env("SUPABASE_SERVICE_ROLE_KEY"), { auth: { persistSession: false } });
const composio = new Composio({ apiKey: env("RECO_COMPOSIO_API_KEY") });
const RPM = Number(env("RECO_COMPOSIO_RPM", "60")) || 60;

// Keep in step with COMPOSIO_ACTIONS in packages/agent/src/tools.ts (X is "Soon": not here yet).
const ACTIONS = new Set([
  "GMAIL_FETCH_EMAILS",
  "GMAIL_FETCH_MESSAGE_BY_THREAD_ID",
  "GMAIL_GET_ATTACHMENT",
  "GMAIL_SEND_EMAIL",
  "GMAIL_REPLY_TO_THREAD",
  "GMAIL_CREATE_EMAIL_DRAFT",
  "LINKEDIN_CREATE_LINKED_IN_POST",
  "REDDIT_CREATE_REDDIT_POST",
  "REDDIT_POST_REDDIT_COMMENT",
  "REDDIT_RETRIEVE_POST_COMMENTS",
  "REDDIT_RETRIEVE_SPECIFIC_COMMENT",
]);
const TOOLKITS = new Set(["gmail", "linkedin", "reddit", "googledrive", "one_drive", "instagram"]);

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
const fail = (message: string, status = 400) => json({ error: { message } }, status);

Deno.serve(async (req) => {
  const token = req.headers.get("authorization")?.replace(/^Bearer\s+/i, "");
  const { data: who } = token ? await admin.auth.getUser(token) : { data: { user: null } };
  const user = who.user;
  if (!user) return fail("Sign in to Reco to use Reco Cloud's connectors.", 401);

  const ok = (await admin.rpc("cloud_rate_hit", { p_bucket: `composio:${user.id}`, p_limit: RPM })).data !== false;
  if (!ok) return fail("You're going a little fast. Try again in a minute.", 429);

  const path = new URL(req.url).pathname.replace(/^.*\/reco-composio/, "") || "/";
  const body = req.method === "POST" ? await req.json().catch(() => ({})) : {};
  try {
    if (req.method === "POST" && path === "/authorize") {
      const toolkit = String(body.toolkit ?? "").toLowerCase();
      if (!TOOLKITS.has(toolkit)) return fail("Reco can't connect that app yet.");
      const r = await composio.toolkits.authorize(user.id, toolkit);
      return json({ id: r.id, redirectUrl: r.redirectUrl ?? null });
    }
    if (req.method === "GET" && path === "/connections") {
      const r = await composio.connectedAccounts.list({ userIds: [user.id] });
      return json((r.items ?? []).map((a) => ({ id: a.id, toolkit: a.toolkit?.slug ?? "", status: a.status })));
    }
    const del = path.match(/^\/connections\/([\w-]+)$/);
    if (req.method === "DELETE" && del) {
      // Only the caller's own connections.
      const mine = await composio.connectedAccounts.list({ userIds: [user.id] });
      if (!(mine.items ?? []).some((a) => a.id === del[1])) return fail("Not found", 404);
      await composio.connectedAccounts.delete(del[1]);
      return json({ ok: true });
    }
    if (req.method === "POST" && path === "/tools") {
      const slugs = (Array.isArray(body.slugs) ? body.slugs : []).map(String).filter((s: string) => ACTIONS.has(s));
      if (!slugs.length) return json([]);
      const tools = await composio.tools.getRawComposioTools({ tools: slugs });
      return json(
        tools.map((t) => ({ slug: t.slug, description: t.description ?? t.name ?? t.slug, input: t.inputParameters ?? { type: "object", properties: {} } })),
      );
    }
    if (req.method === "POST" && path === "/execute") {
      const slug = String(body.slug ?? "");
      if (!ACTIONS.has(slug)) return fail("Reco doesn't use that action.", 403);
      const args = body.arguments && typeof body.arguments === "object" ? body.arguments : {};
      const r = await composio.tools.execute(slug, { userId: user.id, arguments: args, dangerouslySkipVersionCheck: true });
      return json(r);
    }
    return fail("Not found", 404);
  } catch (e) {
    return fail(e instanceof Error ? e.message.slice(0, 300) : String(e), 502);
  }
});
