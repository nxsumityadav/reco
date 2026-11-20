import { timingSafeEqual } from "node:crypto";
import { clientIp, json, readJson, sameOrigin } from "./_lib/http.js";
import { getStore } from "./_lib/store.js";

// POST /api/download  { code }
// Checks the invite code against RECO_INVITE_CODES (comma-separated) and only
// then hands back RECO_DMG_URL. Neither value ever reaches the client bundle.

function codes(): string[] {
  return (process.env.RECO_INVITE_CODES ?? "")
    .split(",")
    .map((c) => c.trim())
    .filter(Boolean);
}

function matches(given: string, expected: string): boolean {
  const a = Buffer.from(given);
  const b = Buffer.from(expected);
  // Compare equal-length buffers in constant time; length alone leaks little.
  return a.length === b.length && timingSafeEqual(a, b);
}

export async function POST(req: Request): Promise<Response> {
  if (!sameOrigin(req)) return json({ error: "Not allowed." }, 403);

  const valid = codes();
  const url = process.env.RECO_DMG_URL;
  if (valid.length === 0 || !url) {
    console.error("[download] RECO_INVITE_CODES or RECO_DMG_URL is not set");
    return json({ error: "Downloads aren't open yet. Please check back soon." }, 503);
  }

  // Guessing codes should be slow: 8 tries per IP per 15 minutes.
  const store = getStore();
  if (store) {
    const tries = await store.hit(`download:${clientIp(req)}`, 900);
    if (tries > 8) return json({ error: "Too many tries. Please wait 15 minutes and try again." }, 429);
  }

  const body = await readJson(req, 512);
  const given = typeof body?.code === "string" ? body.code.trim() : "";
  if (!given || given.length > 64) return json({ error: "Enter the invite code you were sent." }, 400);

  const hit = valid.find((c) => matches(given, c));
  if (!hit) return json({ error: "That code didn't work. Check it and try again, or join the waitlist for one." }, 401);

  await store?.countInvite(hit).catch(() => {});
  return json({ url });
}

export function GET(): Response {
  return json({ error: "Method not allowed." }, 405, { allow: "POST" });
}
