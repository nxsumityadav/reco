import { clientIp, json, readJson, sameOrigin } from "./_lib/http.js";
import { getStore } from "./_lib/store.js";

// POST /api/waitlist  { email, company? }
// `company` is a honeypot: hidden from people, filled in by form bots.
// The list itself is never readable from here; see the README for exporting it.

const EMAIL = /^[^\s@<>()[\]\\,;:"]+@[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?(?:\.[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?)*\.[A-Za-z]{2,}$/;

export function normalizeEmail(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const email = raw.trim().toLowerCase();
  if (email.length < 6 || email.length > 254) return null;
  const local = email.split("@")[0] ?? "";
  if (local.length > 64) return null;
  return EMAIL.test(email) ? email : null;
}

export async function POST(req: Request): Promise<Response> {
  if (!sameOrigin(req)) return json({ error: "Not allowed." }, 403);

  const store = getStore();
  if (!store) {
    console.error("[waitlist] no database configured (KV_REST_API_URL / KV_REST_API_TOKEN)");
    return json({ error: "The waitlist is closed for a moment. Please try again later." }, 503);
  }

  // Ten tries an hour per IP is plenty for a person and dull for a script.
  const tries = await store.hit(`waitlist:${clientIp(req)}`, 3600);
  if (tries > 10) return json({ error: "Too many tries. Please wait a bit and try again." }, 429);

  const body = await readJson(req);
  if (!body) return json({ error: "Something went wrong. Please try again." }, 400);

  // Bots fill every field; quietly accept and drop.
  if (typeof body.company === "string" && body.company.trim() !== "") return json({ ok: true });

  const email = normalizeEmail(body.email);
  if (!email) return json({ error: "That email doesn't look right." }, 400);

  // Same answer whether new or already on the list, so the form can't be
  // used to check who has signed up.
  await store.addEmail(email, Date.now());
  return json({ ok: true });
}

export function GET(): Response {
  return json({ error: "Method not allowed." }, 405, { allow: "POST" });
}
