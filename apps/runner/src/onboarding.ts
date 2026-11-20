import { indexWith, mergeFacts } from "@reco/agent";
import type { Settings, Store } from "./store";

const TONE: Record<Settings["prefs"]["tone"], string> = {
  polite: "Polite and patient with brands",
  firm: "Firm but polite with brands",
  very_firm: "Very firm with brands: cite rules and deadlines, escalate quickly",
};

/** Turn onboarding answers into memory facts. Never phone, address or email: those stay in the vault. */
export function onboardingFacts(s: Settings): { path: string; facts: string[] }[] {
  const { name, city, state } = s.profile;
  const p = s.prefs;
  const where = [city, state].filter(Boolean).join(", ");
  const profile = [
    name && `Name: ${name} (use "${name.split(/\s+/)[0]}" when addressing them)`,
    where && `Lives in ${where}, India`,
    city && `For consumer complaints: District Consumer Disputes Redressal Commission covering ${city}${state ? `, ${state}` : ""} (filing online via e-Daakhil)`,
    state && `State commission: ${state} State Consumer Disputes Redressal Commission`,
    p.language && `Writes to brands in ${p.language}`,
  ].filter(Boolean) as string[];
  const prefs = [
    TONE[p.tone],
    p.shops.length > 0 && `Shops most at ${p.shops.join(", ")}`,
    p.publicPosts ? "Public posts on X or LinkedIn are OK when a brand stops replying" : "Never post publicly about their cases",
  ].filter(Boolean) as string[];
  return [
    { path: "profile.md", facts: profile },
    { path: "preferences.md", facts: prefs },
  ].filter((u) => u.facts.length);
}

/** Write the onboarding facts to memory and keep MEMORY.md linking them. Returns the files touched. */
export function seedMemory(store: Store, s: Settings): string[] {
  const memory = store.memory();
  const written: string[] = [];
  for (const u of onboardingFacts(s)) {
    const merged = mergeFacts(memory.find((f) => f.path === u.path)?.content, u.path, u.facts);
    if (merged) {
      store.writeMemory(u.path, merged, "user");
      written.push(u.path);
    }
  }
  if (written.length) {
    const index = store.memory().find((f) => f.path === "MEMORY.md")?.content ?? "# Memory\n";
    const next = indexWith(index, written);
    if (next) store.writeMemory("MEMORY.md", next, "user");
  }
  return written;
}
