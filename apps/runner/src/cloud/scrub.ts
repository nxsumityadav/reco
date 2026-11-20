/**
 * The vault never reaches the cloud in plain text. Everything the Mac sends (case, thread rows,
 * drafts, agent state, memory, settings) goes through `scrubVault` first: each saved value is
 * replaced with its {{vault.x}} placeholder, in every form it can take inside the JSON (as is,
 * escaped once, escaped twice inside LangGraph's own JSON, and a phone number's bare digits).
 */
import { VAULT_FIELDS, type VaultField } from "@reco/agent";

type Values = Partial<Record<VaultField, string>>;

const esc = (s: string) => JSON.stringify(s).slice(1, -1);

/** The strings to look for, longest first so a longer value isn't half-replaced by a shorter one. */
function needles(vault: Values): [string, string][] {
  const out: [string, string][] = [];
  for (const f of VAULT_FIELDS) {
    const v = vault[f]?.trim();
    if (!v || v.length < 3) continue;
    const token = `{{vault.${f}}}`;
    for (const form of new Set([v, esc(v), esc(esc(v))])) out.push([form, token]);
    if (f === "phone") {
      const digits = v.replace(/\D/g, "");
      if (digits.length >= 7) out.push([digits, token]);
      // +91 98765 43210 → also the last ten digits, the way Indian sites often show it.
      if (digits.length > 10) out.push([digits.slice(-10), token]);
    }
  }
  return out.sort((a, b) => b[0].length - a[0].length);
}

/** A deep copy of `value` with every vault value replaced by its placeholder. */
export function scrubVault<T>(value: T, vault: Values): T {
  const list = needles(vault);
  if (!list.length || value === undefined) return value;
  // Values with letters or spaces can't be part of a JSON number: replace them in the JSON text,
  // which also reaches them inside escaped JSON-in-JSON. All-digit ones (a PIN code, a phone's
  // bare digits) only inside strings, so a timestamp that happens to contain them stays a number.
  const text = list.filter(([from]) => !/^\d+$/.test(from));
  const digits = list.filter(([from]) => /^\d+$/.test(from));
  let json = JSON.stringify(value);
  for (const [from, to] of text) json = json.split(from).join(to);
  return inStrings(JSON.parse(json), digits) as T;
}

function inStrings(v: unknown, pairs: [string, string][]): unknown {
  if (!pairs.length) return v;
  if (typeof v === "string") {
    const t = v.trimStart();
    // LangGraph's saved state is JSON inside a string: go through it the same way.
    if (t.startsWith("{") || t.startsWith("[")) {
      try {
        return JSON.stringify(inStrings(JSON.parse(v), pairs));
      } catch {
        /* just text that starts with a brace */
      }
    }
    return pairs.reduce((s, [from, to]) => s.split(from).join(to), v);
  }
  if (Array.isArray(v)) return v.map((x) => inStrings(x, pairs));
  if (v && typeof v === "object") return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, inStrings(x, pairs)]));
  return v;
}

/** True if any vault value is still in `value` (a last check before anything is sent). */
export function leaksVault(value: unknown, vault: Values): boolean {
  const json = JSON.stringify(value ?? null);
  const strings: string[] = [];
  const walk = (v: unknown): void => {
    if (typeof v === "string") {
      strings.push(v);
      try {
        if (/^\s*[[{]/.test(v)) walk(JSON.parse(v));
      } catch {
        /* text */
      }
    } else if (Array.isArray(v)) v.forEach(walk);
    else if (v && typeof v === "object") Object.values(v).forEach(walk);
  };
  walk(value);
  return needles(vault).some(([from]) => (/^\d+$/.test(from) ? strings.some((s) => s.includes(from)) : json.includes(from)));
}
