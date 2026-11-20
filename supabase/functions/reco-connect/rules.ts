// The safety rules of the reco-connect proxy, kept free of Deno APIs so they can be tested anywhere.
// Every Composio call is pinned to the signed-in person's own Composio user (their Supabase id);
// file paths stay inside their own folder.

/** Composio's API versions in paths (/api/v3/… and /api/v3.1/…) compared as one. */
export const norm = (path: string) => path.replace(/^\/api\/v3(\.1)?\//, "/api/v3/");

/** Composio endpoints Reco uses, by method. Anything else is refused. */
const ALLOWED: [string, RegExp][] = [
  ["GET", /^\/api\/v3\/tools(\/[A-Z0-9_]+)?$/],
  ["GET", /^\/api\/v3\/toolkits(\/[a-z0-9_]+)?$/],
  ["POST", /^\/api\/v3\/tools\/execute\/[A-Z0-9_]+$/],
  ["GET", /^\/api\/v3\/auth_configs$/],
  ["GET", /^\/api\/v3\/connected_accounts$/],
  ["POST", /^\/api\/v3\/connected_accounts(\/link)?$/],
  ["GET", /^\/api\/v3\/connected_accounts\/[A-Za-z0-9_-]+$/],
  ["DELETE", /^\/api\/v3\/connected_accounts\/[A-Za-z0-9_-]+$/],
  ["POST", /^\/api\/v3\/files\/upload\/request$/],
];

export function allowed(method: string, path: string): boolean {
  if (/\.\.|\/\//.test(path)) return false;
  return ALLOWED.some(([m, re]) => m === method && re.test(norm(path)));
}

/** A connected-account id in the path, when the call is about one account. */
export function accountIdOf(path: string): string | null {
  // "link" is an action (start a sign-in), not an account: no ownership check for it.
  const id = norm(path).match(/^\/api\/v3\/connected_accounts\/([A-Za-z0-9_-]+)$/)?.[1] ?? null;
  return id && id !== "link" ? id : null;
}

/** Query string with every user filter replaced by this person. */
export function pinQuery(search: URLSearchParams, uid: string): URLSearchParams {
  const q = new URLSearchParams(search);
  for (const k of ["user_id", "user_ids", "user_ids[]", "userId", "userIds"]) {
    if (q.has(k)) q.delete(k);
  }
  return q;
}

/** Adds the person as the only user filter for list calls. */
export function pinList(path: string, q: URLSearchParams, uid: string) {
  if (norm(path) === "/api/v3/connected_accounts") q.set("user_ids", uid);
  return q;
}

/** JSON body with the user forced to this person and no hand-picked account. */
export function pinBody(path: string, body: unknown, uid: string): unknown {
  if (!body || typeof body !== "object" || Array.isArray(body)) return body;
  const b: Record<string, unknown> = { ...(body as Record<string, unknown>) };
  for (const k of ["user_id", "userId", "entity_id", "entityId"]) delete b[k];
  b.user_id = uid;
  // Executing a tool: Composio picks this person's own connected account.
  if (/^\/api\/v3\/tools\/execute\//.test(norm(path))) {
    delete b.connected_account_id;
    delete b.connectedAccountId;
  }
  // Starting a connection: the account always belongs to this person.
  if (/^\/api\/v3\/connected_accounts/.test(norm(path)) && b.connection && typeof b.connection === "object") {
    b.connection = { ...(b.connection as Record<string, unknown>), user_id: uid };
  }
  return b;
}

/** A storage key inside the person's own folder, or null if the path tries to leave it. */
export function fileKey(uid: string, path: string): string | null {
  const clean = path.replace(/^\/+/, "");
  if (!clean || clean.length > 400 || clean.split("/").some((p) => p === ".." || p === ".") || /[\x00-\x1f\\]/.test(clean)) return null;
  return `users/${uid}/${clean}`;
}
