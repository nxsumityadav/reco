/**
 * Reco's own Composio account, through the reco-composio Supabase function with the person's
 * session (Reco Cloud keys). The Composio key stays on Reco's server; the person's apps are
 * connected under their Reco account (Composio user id = Supabase user id), the same identity the
 * cloud worker uses while the Mac is off.
 */
import type { ComposioProxy } from "@reco/agent";
import type { ComposioAccounts } from "../runs";

export function recoComposio(session: () => { supabaseUrl: string; token: string } | null, f: typeof fetch = fetch): ComposioProxy & ComposioAccounts {
  const call = async <T>(method: string, path: string, body?: unknown): Promise<T> => {
    const s = session();
    if (!s) throw new Error("Sign in to Reco to use Reco Cloud's connectors.");
    const res = await f(`${s.supabaseUrl.replace(/\/$/, "")}/functions/v1/reco-composio${path}`, {
      method,
      headers: { authorization: `Bearer ${s.token}`, "content-type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(90_000),
    });
    const text = await res.text();
    const data = text ? JSON.parse(text) : null;
    if (!res.ok) throw new Error(data?.error?.message ?? data?.error ?? `Reco Cloud connectors: ${res.status}`);
    return data as T;
  };
  return {
    tools: (slugs) => call("POST", "/tools", { slugs }),
    execute: (slug, args) => call("POST", "/execute", { slug, arguments: args }),
    authorize: (toolkit) => call("POST", "/authorize", { toolkit }),
    connections: () => call("GET", "/connections"),
    disconnect: async (id) => void (await call("DELETE", `/connections/${encodeURIComponent(id)}`)),
  };
}
