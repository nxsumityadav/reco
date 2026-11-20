#!/usr/bin/env node
// Prints the waitlist as CSV (email,joined_at) and invite-code use counts.
// Reads KV_REST_API_URL / KV_REST_API_TOKEN (or UPSTASH_REDIS_REST_URL / _TOKEN)
// from the environment or from .env.local, e.g. after `vercel env pull .env.local`.
//
//   pnpm waitlist > waitlist.csv

import { existsSync, readFileSync } from "node:fs";

if (existsSync(".env.local")) {
  for (const line of readFileSync(".env.local", "utf8").split("\n")) {
    const m = /^\s*([A-Z0-9_]+)\s*=\s*"?(.*?)"?\s*$/.exec(line);
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2];
  }
}

const url = process.env.KV_REST_API_URL ?? process.env.UPSTASH_REDIS_REST_URL;
const token = process.env.KV_REST_API_TOKEN ?? process.env.UPSTASH_REDIS_REST_TOKEN;
if (!url || !token) {
  console.error("Set KV_REST_API_URL and KV_REST_API_TOKEN (run `vercel env pull .env.local` in apps/site).");
  process.exit(1);
}

async function redis(...command) {
  const res = await fetch(url, {
    method: "POST",
    headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
    body: JSON.stringify(command),
  });
  const body = await res.json();
  if (!res.ok || body.error) throw new Error(body.error ?? `HTTP ${res.status}`);
  return body.result;
}

const flat = await redis("ZRANGE", "reco:waitlist", "0", "-1", "WITHSCORES");
console.log("email,joined_at");
for (let i = 0; i < flat.length; i += 2) {
  console.log(`${flat[i]},${new Date(Number(flat[i + 1])).toISOString()}`);
}

const invites = await redis("HGETALL", "reco:invites");
const pairs = [];
for (let i = 0; i < (invites?.length ?? 0); i += 2) pairs.push(`${invites[i]}: ${invites[i + 1]}`);
console.error(`\n${flat.length / 2} on the waitlist.${pairs.length ? ` Invite downloads: ${pairs.join(", ")}.` : ""}`);
