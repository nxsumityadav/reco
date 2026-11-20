import { Redis } from "@upstash/redis";

/**
 * Storage for the waitlist and the rate limits: Upstash Redis, added to the
 * Vercel project from the Marketplace (Storage → Upstash → Redis, free plan).
 * The integration sets KV_REST_API_URL / KV_REST_API_TOKEN; a database made
 * directly on upstash.com gives UPSTASH_REDIS_REST_URL / _TOKEN. Either works.
 *
 * Local `pnpm dev` with no database configured falls back to memory, so the
 * forms can be tried without credentials. On Vercel a missing database is an
 * error, never a silent fallback.
 */
export interface Store {
  /** Adds the email if new. Returns false when it was already there. */
  addEmail(email: string, at: number): Promise<boolean>;
  /** Counts a hit for `key` in a fixed window; returns the count so far. */
  hit(key: string, windowSeconds: number): Promise<number>;
  /** Counts a successful invite redemption, for the owner's own stats. */
  countInvite(code: string): Promise<void>;
}

const WAITLIST_KEY = "reco:waitlist";

function redisFromEnv(): Redis | null {
  const url = process.env.KV_REST_API_URL ?? process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.KV_REST_API_TOKEN ?? process.env.UPSTASH_REDIS_REST_TOKEN;
  if (!url || !token) return null;
  return new Redis({ url, token });
}

function redisStore(redis: Redis): Store {
  return {
    async addEmail(email, at) {
      // A sorted set keyed by email: dedupes for free and keeps join order.
      const added = await redis.zadd(WAITLIST_KEY, { nx: true }, { score: at, member: email });
      return added === 1;
    },
    async hit(key, windowSeconds) {
      const k = `reco:rl:${key}`;
      const n = await redis.incr(k);
      if (n === 1) await redis.expire(k, windowSeconds);
      return n;
    },
    async countInvite(code) {
      await redis.hincrby("reco:invites", code, 1);
    },
  };
}

// Dev only: lives as long as the Vite server.
const memory = { emails: new Map<string, number>(), hits: new Map<string, { n: number; until: number }>() };
const memoryStore: Store = {
  async addEmail(email, at) {
    if (memory.emails.has(email)) return false;
    memory.emails.set(email, at);
    console.log(`[waitlist] (memory) ${email} · ${memory.emails.size} total`);
    return true;
  },
  async hit(key, windowSeconds) {
    const now = Date.now();
    const cur = memory.hits.get(key);
    if (!cur || cur.until < now) {
      memory.hits.set(key, { n: 1, until: now + windowSeconds * 1000 });
      return 1;
    }
    cur.n += 1;
    return cur.n;
  },
  async countInvite() {},
};

let cached: Store | null | undefined;

/** The store, or null when no database is configured outside local dev. */
export function getStore(): Store | null {
  if (cached !== undefined) return cached;
  const redis = redisFromEnv();
  if (redis) cached = redisStore(redis);
  else if (process.env.RECO_DEV_MEMORY === "1") cached = memoryStore;
  else cached = null;
  return cached;
}
