/**
 * Personal data the model never sees.
 *
 * Phone, address, PIN code and similar fields live encrypted (Supabase Vault in the cloud,
 * the macOS Keychain on device). The model only knows their names and writes placeholders like
 * {{vault.phone}}. The browser tool swaps in the real value at the last moment, and anything
 * coming back from the page has those values masked again before the model reads it.
 */

export const VAULT_FIELDS = ["email", "phone", "address", "pin_code"] as const;
export type VaultField = (typeof VAULT_FIELDS)[number];

export interface Vault {
  /** Which fields are filled in. Safe to show the model. */
  available(): Promise<VaultField[]>;
  /** Only called inside tools, never by the model. */
  get(field: VaultField): Promise<string | undefined>;
  /**
   * Set when the values live somewhere else (the person's Mac) and this run can't read them, as in
   * a cloud run. A step that needs one waits for that device instead of running here.
   */
  elsewhere?: string;
}

const TOKEN = /\{\{\s*vault\.([a-z_]+)\s*\}\}/g;

/** Replace {{vault.x}} with real values. Unknown fields throw rather than leak a literal token. */
export async function fillTokens(text: string, vault: Vault): Promise<{ value: string; used: VaultField[] }> {
  const used: VaultField[] = [];
  let out = "";
  let last = 0;
  for (const m of text.matchAll(TOKEN)) {
    const field = m[1] as VaultField;
    if (!VAULT_FIELDS.includes(field)) throw new Error(`Unknown vault field: ${field}`);
    const v = await vault.get(field);
    if (v === undefined) throw new Error(`The user hasn't saved their ${field.replace("_", " ")} yet. Ask them with ask_user.`);
    out += text.slice(last, m.index) + v;
    last = m.index! + m[0].length;
    used.push(field);
  }
  return { value: out + text.slice(last), used };
}

/** Mask every vault value that appears in text going back to the model. */
export async function redact(text: string, vault: Vault): Promise<string> {
  let out = text;
  for (const f of await vault.available()) {
    const v = await vault.get(f);
    if (v && v.length >= 3) out = out.split(v).join(`{{vault.${f}}}`);
    // phone numbers are often reformatted by sites; also mask the digits-only form
    if (f === "phone" && v) {
      const digits = v.replace(/\D/g, "");
      if (digits.length >= 7) out = out.split(digits).join("{{vault.phone}}");
    }
  }
  return out;
}

export function memoryVault(values: Partial<Record<VaultField, string>>): Vault {
  return {
    available: async () => VAULT_FIELDS.filter((f) => values[f]),
    get: async (f) => values[f],
  };
}

/** A vault whose values stay on another device: the model may use the names, nothing can read them. */
export function remoteVault(fields: readonly string[], where = "your Mac"): Vault {
  const known = VAULT_FIELDS.filter((f) => fields.includes(f));
  return {
    available: async () => known,
    get: async () => undefined,
    elsewhere: where,
  };
}

/** The vault fields a tool call's arguments refer to ({{vault.phone}} → "phone"). */
export function vaultTokensIn(args: unknown): VaultField[] {
  const found = new Set<VaultField>();
  for (const m of JSON.stringify(args ?? null).matchAll(TOKEN)) if (VAULT_FIELDS.includes(m[1] as VaultField)) found.add(m[1] as VaultField);
  return [...found];
}

/** Fill tokens in every string inside tool arguments. */
export async function fillArgs<T>(args: T, vault: Vault): Promise<T> {
  if (typeof args === "string") return (await fillTokens(args, vault)).value as T;
  if (Array.isArray(args)) return (await Promise.all(args.map((a) => fillArgs(a, vault)))) as T;
  if (args && typeof args === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(args)) out[k] = await fillArgs(v, vault);
    return out as T;
  }
  return args;
}
