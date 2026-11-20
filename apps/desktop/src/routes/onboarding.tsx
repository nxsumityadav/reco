import { invoke } from "@tauri-apps/api/core";
import { ArrowLeft01Icon, ArrowRight01Icon, CloudIcon, Key01Icon, SecurityLockIcon, Tick02Icon } from "@hugeicons/core-free-icons";
import { useEffect, useState, type ReactNode } from "react";
import { useNavigate } from "react-router";
import { toast } from "sonner";
import { Icon } from "@/components/icon";
import { BrandLogo, Logo } from "@/components/reco";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { AutonomyMode } from "@/lib/store";
import { errorText, native, isTauri } from "@/lib/native";
import { KeychainBanner } from "@/components/keychain-banner";
import { KeyField } from "@/components/key-field";
import { providerById } from "@/data/providers";
import { PlacePicker } from "@/components/place-picker";
import { Segmented, type SegmentOption } from "@/components/segmented";
import { useRunner, type Prefs } from "@/lib/runner";
import { KeyDialog } from "@/routes/settings/connectors";
import { AddProviderDialog } from "@/routes/settings/models";
import { useAuth } from "@/lib/auth";
import { modeMeta, useStore } from "@/lib/store";
import { cn } from "@/lib/utils";


type SlotKey = "model" | "search" | "browser" | "apps";
type Step = "welcome" | "mode" | SlotKey | "you" | "style" | "done";
const order: Step[] = ["welcome", "mode", "model", "search", "browser", "apps", "you", "style", "done"];

/** Where Indians most often need help. Picked ones go to memory so Reco knows them up front. */
const SHOPS = [
  { id: "amazon", name: "Amazon" },
  { id: "flipkart", name: "Flipkart" },
  { id: "myntra", name: "Myntra" },
  { id: "meesho", name: "Meesho" },
  { id: "ajio", name: "Ajio" },
  { id: "nykaa", name: "Nykaa" },
  { id: "swiggy", name: "Swiggy" },
  { id: "zomato", name: "Zomato" },
  { id: "blinkit", name: "Blinkit" },
  { id: "zepto", name: "Zepto" },
  { id: "croma", name: "Croma" },
  { id: "tatacliq", name: "Tata CLiQ" },
  { id: "airtel", name: "Airtel" },
  { id: "jio", name: "Jio" },
];

const TONES: SegmentOption<Prefs["tone"]>[] = [
  { value: "polite", label: "Polite" },
  { value: "firm", label: "Firm" },
  { value: "very_firm", label: "Very firm" },
];
const LANGS: SegmentOption<string>[] = [
  { value: "English", label: "English" },
  { value: "Hindi", label: "Hindi" },
  { value: "English and Hindi", label: "Both" },
];

interface Choice {
  id: string; //       logo / keychain id
  name: string;
  limit: string; //    what the free tier gives you
  needsKey: boolean;
  site?: string;
  keyHint?: string;
}

/** A good everyday model for a provider, so onboarding doesn't need a model step. */
function pickModel(provider: string, ids: string[]) {
  const prefer: Record<string, string[]> = {
    gemini: ["gemini-2.5-flash", "gemini-flash-latest", "gemini-2.0-flash"],
    anthropic: ["sonnet", "haiku"],
  };
  for (const p of prefer[provider] ?? []) {
    const hit = ids.find((id) => id.includes(p) && !/preview|exp|lite|image|tts|audio/i.test(id));
    if (hit) return hit;
  }
  return ids[0];
}

/** The user's own OpenCode install: offered first when it's found. */
const LOCAL: Choice = { id: "opencode-local", name: "OpenCode", limit: "Installed on this Mac · free, no key", needsKey: false };

/** Best free option per slot, with honest limits. The first in each list is recommended. */
const slots: { key: SlotKey; title: string; sub: string; options: Choice[]; optional?: boolean }[] = [
  {
    key: "model",
    title: "Pick an AI model",
    sub: "This is Reco's brain. Your key is tested, then stored encrypted on this Mac.",
    options: [
      { id: "gemini", name: "Gemini", limit: "Free key from Google AI Studio", needsKey: true, site: "aistudio.google.com" },
      { id: "anthropic", name: "Claude", limit: "Best at careful, long tasks · paid key", needsKey: true, site: "console.anthropic.com" },
    ],
  },
  {
    key: "search",
    title: "Pick a web search",
    sub: "Used to find brand contacts, policies and consumer rules.",
    options: [
      { id: "tinyfish", name: "TinyFish", limit: "Free key · 12,000 searches a day", needsKey: true, site: "tinyfish.ai" },
      { id: "firecrawl", name: "Firecrawl", limit: "Free key · 1,000 credits", needsKey: true, site: "firecrawl.dev" },
    ],
  },
  {
    key: "browser",
    title: "Pick a browser",
    sub: "Reco uses it to fill complaint and support forms.",
    options: [
      { id: "chrome", name: "Chrome on this Mac", limit: "No key · free, and you can take over any time", needsKey: false },
    ],
  },
  {
    key: "apps",
    title: "Connect your apps",
    sub: "Lets Reco read order emails and write to brands from your Gmail, X and more.",
    options: [{ id: "composio", name: "Composio", limit: "Free plan · no card needed", needsKey: true, site: "platform.composio.dev", keyHint: "Paste your Composio project key (ak_…)" }],
  },
];

export function OnboardingRoute() {
  const navigate = useNavigate();
  const { mode, setMode, setPaused } = useStore();
  const [step, setStep] = useState<Step>("welcome");
  // Reco Cloud (Reco's own AI, free within a daily limit) unless sign-in isn't set up in this build.
  const { session, disabled: noAccounts } = useAuth();
  const [runOn, setRunOn] = useState<"local" | "cloud">(noAccounts ? "local" : "cloud");
  const [picked, setPicked] = useState<Record<string, string>>(() => Object.fromEntries(slots.map((s) => [s.key, s.options[0].id])));
  const { api, state, refresh, reload } = useRunner();
  const [keys, setKeys] = useState<Record<string, string>>({});
  const [keyFor, setKeyFor] = useState<Choice | null>(null);
  const [modelFor, setModelFor] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [email, setEmail] = useState(session?.user.email ?? "");
  const [place, setPlace] = useState({ state: "", city: "" });
  const [pin, setPin] = useState("");
  const [prefs, setPrefs] = useState<Prefs>({ tone: "firm", language: "English", shops: [], publicPosts: true });

  const [openCode, setOpenCode] = useState(false);
  useEffect(() => {
    void native.serviceKeyStatus(["tinyfish", "firecrawl", "composio"]).then(setKeys);
    void native.detectOpenCode().then((p) => {
      if (!p) return;
      setOpenCode(true);
      setPicked((x) => ({ ...x, model: LOCAL.id }));
    });
  }, []);

  // On Reco Cloud, Reco brings the AI, search, browser and apps, so those steps are skipped.
  const steps = runOn === "cloud" ? order.filter((s) => !["model", "search", "browser", "apps"].includes(s)) : order;
  const i = steps.indexOf(step);
  const next = () => setStep(steps[Math.min(i + 1, steps.length - 1)]);
  const back = () => setStep(steps[Math.max(i - 1, 0)]);
  const finish = async () => {
    try {
      if (!api) throw new Error("Reco is still starting. Try again in a moment.");
      await api.patchSettings({ modelsMode: runOn === "cloud" ? "cloud" : "own", keysMode: runOn === "cloud" ? "cloud" : "own" });
      const r = await api.onboard({
        profile: { name: name.trim(), email: email.trim(), city: place.city.trim(), state: place.state },
        prefs,
        mode,
      });
      await refresh();
      setPaused(false); // signing back in resumes the agents
      if (r.memory.length) toast("Reco saved what it learned about you", { description: "You can edit it any time in Memory." });
    } catch (e) {
      // Don't pretend setup finished if Reco couldn't save it.
      toast.error("Couldn't finish setup", { description: errorText(e) });
      return;
    }
    navigate("/", { replace: true });
  };

  const models = state?.runner.models.map((m) => m.provider) ?? [];

  // Keys pasted right on the page: tested for real, then stored encrypted.
  const [savedLast4, setSavedLast4] = useState<Record<string, string>>({});
  const loadSaved = () =>
    native
      .listSavedProviders()
      .then((list) => setSavedLast4(Object.fromEntries(list.map((p) => [p.provider, p.last4]))))
      .catch(() => {});
  useEffect(() => {
    void loadSaved();
  }, []);
  const saveServiceKey = async (id: string, key: string) => {
    const l4 = await native.saveServiceKey(id, key);
    setKeys((k) => ({ ...k, [id]: l4 }));
    await reload();
  };
  const saveModelKey = async (id: string, key: string) => {
    const list = await native.listModels(id, key);
    const model = pickModel(id, list.map((m) => m.id));
    if (!model) throw new Error("This key works but has no chat models available.");
    await native.saveProvider({ provider: id, label: providerById(id).name, apiKey: key, model });
    await loadSaved();
    await reload();
  };
  const allSlots = slots.map((sl) => (sl.key === "model" && openCode ? { ...sl, options: [LOCAL, ...sl.options] } : sl));
  const ready = (c: Choice) =>
    c.id === "chrome"
      ? state?.runner.browser === "local"
      : allSlots[0].options.some((o) => o.id === c.id)
        ? models.includes(c.id)
        : !c.needsKey || !!keys[c.id];

  // OpenCode is installed: connect it right away, free and with no key.
  const [autoTried, setAutoTried] = useState(false);
  useEffect(() => {
    if (step !== "model" || !openCode || autoTried || !state || models.length) return;
    setAutoTried(true);
    void (async () => {
      try {
        const list = await native.listModels(LOCAL.id);
        if (!list[0]) return;
        await native.saveProvider({ provider: LOCAL.id, label: "OpenCode on this Mac", model: list[0].id });
        await reload();
        toast("Connected OpenCode on this Mac", { description: "Free models, no key needed." });
      } catch {
        // Leave the choice to the user.
      }
    })();
  }, [step, openCode, autoTried, state, models.length, reload]);
  const choiceFor = (slot: (typeof allSlots)[number]) => slot.options.find((o) => o.id === picked[slot.key]) ?? slot.options[0];


  return (
    <div data-tauri-drag-region className="relative flex h-svh flex-col items-center overflow-y-auto bg-background px-6">
      {step !== "welcome" && step !== "done" && (
        <div className="fixed top-0 inset-x-0 z-10 flex h-14 items-center justify-center gap-1.5" aria-hidden>
          {steps.slice(1, -1).map((s) => (
            <span key={s} className={cn("h-1.5 rounded-full transition-all duration-300", s === step ? "w-5 bg-foreground/70" : "w-1.5 bg-foreground/15")} />
          ))}
        </div>
      )}

      <KeychainBanner className="fixed top-14 left-1/2 z-20 w-[min(560px,90%)] -translate-x-1/2" />
      <div key={step} className="arrive flex w-full max-w-[520px] flex-1 flex-col justify-center py-14">
        {step === "welcome" && (
          <div className="flex flex-col items-center text-center">
            <Logo className="pop size-10" />
            <div className="mt-5 font-serif text-[28px] leading-[1.15] font-medium tracking-[-0.015em]">Get brands to make it right</div>
            <p className="mt-2.5 max-w-[380px] text-[14px] leading-relaxed text-muted-foreground">
              Tell Reco what went wrong with a purchase. It gathers the proof, writes to the brand and keeps going until it's sorted.
            </p>
            <Button size="lg" className="mt-7 h-9 rounded-lg px-4 text-[14px]" onClick={next}>
              Get started
              <Icon icon={ArrowRight01Icon} className="size-4" />
            </Button>
          </div>
        )}

        {step === "mode" && (
          <>
            <Heading title="Which AI should Reco use?" />
            <div className="grid gap-3 sm:grid-cols-2">
              {!noAccounts && (
                <RunCard
                  selected={runOn === "cloud"}
                  onClick={() => setRunOn("cloud")}
                  icon={CloudIcon}
                  title="Reco Cloud"
                  badge="Free"
                  lines={["AI, search and apps included", "No API keys to set up", "Free every day"]}
                />
              )}
              <RunCard
                selected={runOn === "local"}
                onClick={() => setRunOn("local")}
                icon={Key01Icon}
                title="Your own keys"
                badge="No limits"
                lines={["OpenAI, Claude, Gemini, Sarvam and more", "Pay your provider directly", "Switch any time in Settings"]}
              />
            </div>
            <Footer onBack={back} onNext={next} />
          </>
        )}

        {allSlots.map(
          (slot) =>
            step === slot.key && (
              <div key={slot.key}>
                <Heading title={slot.title} sub={slot.sub} />
                <div className={cn("grid gap-3", slot.options.length > 1 && "sm:grid-cols-2")}>
                  {slot.options.map((c, idx) => {
                    const sel = choiceFor(slot).id === c.id;
                    const ok = ready(c);
                    return (
                      <div
                        key={c.id}
                        role="radio"
                        aria-checked={sel}
                        tabIndex={0}
                        onClick={() => setPicked((p) => ({ ...p, [slot.key]: c.id }))}
                        onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && setPicked((p) => ({ ...p, [slot.key]: c.id }))}
                        className={cn(
                          "flex cursor-pointer flex-col items-start gap-3 rounded-2xl bg-card p-4 transition-colors",
                          sel ? "ring-2 ring-primary" : "ring-1 ring-border/60 hover:bg-accent/40",
                        )}
                      >
                        <div className="flex w-full items-start justify-between gap-3">
                          <BrandLogo id={c.id} name={c.name} className="size-9 rounded-[10px]" />
                          {ok ? (
                            <span className="inline-flex h-8 items-center gap-1 rounded-full bg-success/12 px-2.5 text-[12px] font-medium text-success">
                              <Icon icon={Tick02Icon} className="size-3.5" strokeWidth={2.2} />
                              Ready
                            </span>
                          ) : c.id === "chrome" ? (
                            <span className="inline-flex h-8 items-center text-[12px] text-muted-foreground">Not installed</span>
                          ) : c.needsKey ? (
                            <span className="inline-flex h-8 items-center text-[12px] text-muted-foreground">{sel ? "Paste key below" : "Needs a key"}</span>
                          ) : (
                            <Button
                              size="sm"
                              variant={sel ? "default" : "outline"}
                              className="rounded-full px-3"
                              onClick={(e) => {
                                e.stopPropagation();
                                setPicked((p) => ({ ...p, [slot.key]: c.id }));
                                if (slot.key === "model") setModelFor(c.id);
                                else setKeyFor(c);
                              }}
                            >
                              {c.needsKey && <Icon icon={Key01Icon} className="size-3.5" />}
                              {c.needsKey ? "Add key" : "Use"}
                            </Button>
                          )}
                        </div>
                        <div className="leading-tight">
                          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                            <span className="text-[14.5px] font-medium">{c.name}</span>
                            {idx === 0 && <span className="rounded-full bg-primary/10 px-2 py-0.5 text-[11px] font-semibold text-primary">Recommended</span>}
                          </div>
                          <div className="mt-1.5 text-[13px] text-muted-foreground">{c.limit}</div>
                        </div>
                      </div>
                    );
                  })}
                </div>
                {choiceFor(slot).needsKey && (
                  <div className="mt-5">
                    <KeyField
                      key={choiceFor(slot).id}
                      name={choiceFor(slot).name}
                      site={choiceFor(slot).site}
                      placeholder={choiceFor(slot).keyHint}
                      saved={slot.key === "model" ? savedLast4[choiceFor(slot).id] : keys[choiceFor(slot).id]}
                      onSave={(key) => (slot.key === "model" ? saveModelKey(choiceFor(slot).id, key) : saveServiceKey(choiceFor(slot).id, key))}
                    />
                  </div>
                )}
                {slot.key === "model" && (
                  <button type="button" onClick={() => setModelFor("")} className="mt-4 px-1 text-[13px] text-muted-foreground hover:text-foreground">
                    {models.length && !slot.options.some((o) => models.includes(o.id)) ? `Using ${state?.runner.models[0]?.label}. ` : ""}
                    <span className="font-medium text-primary">Use another provider</span>
                  </button>
                )}
                <Footer
                  onBack={back}
                  onNext={next}
                  nextDisabled={slot.key === "model" ? models.length === 0 : !slot.optional && !ready(choiceFor(slot))}
                  nextLabel={slot.optional && !ready(choiceFor(slot)) ? "Skip for now" : "Continue"}
                />
              </div>
            ),
        )}

        {step === "you" && (
          <>
            <Heading title="A little about you" sub="Reco uses this when it writes to brands and picks the right consumer commission." />
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="grid gap-1.5">
                <Label htmlFor="ob-name" className="text-[13px]">Your name</Label>
                <Input id="ob-name" value={name} onChange={(e) => setName(e.target.value)} placeholder="Full name" autoFocus className="h-9" autoComplete="name" />
              </div>
              <div className="grid gap-1.5">
                <Label htmlFor="ob-email" className="text-[13px]">Email</Label>
                <Input id="ob-email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="Where brands reply" className="h-9" autoComplete="email" />
              </div>
              <PlacePicker
                state={place.state}
                city={place.city}
                onChange={setPlace}
                onPin={(p) => {
                  setPin(p);
                  // Private details live encrypted on this Mac, never in Reco's AI.
                  if (isTauri) void invoke("save_vault_field", { field: "pin_code", value: p }).catch(() => {});
                }}
              />
              {pin && (
                <p className="-mt-2 flex items-center gap-1.5 text-[12.5px] text-muted-foreground sm:col-span-2">
                  <Icon icon={SecurityLockIcon} className="size-3.5 text-success" />
                  PIN code {pin}, saved privately on this Mac.
                </p>
              )}
            </div>
            <Footer onBack={back} onNext={next} nextDisabled={!name.trim()} />
          </>
        )}

        {step === "style" && (
          <>
            <Heading title="How should Reco work for you?" />
            <div className="grid gap-7">
              <Question label="Tone with brands">
                <Segmented ariaLabel="Tone with brands" value={prefs.tone} options={TONES} onChange={(tone) => setPrefs((p) => ({ ...p, tone }))} />
              </Question>
              <Question label="Language for messages">
                <Segmented ariaLabel="Language for messages" value={prefs.language} options={LANGS} onChange={(language) => setPrefs((p) => ({ ...p, language }))} />
              </Question>
              <Question label="Where do you shop most?">
                <div className="flex flex-wrap gap-2">
                  {SHOPS.map((b) => {
                    const on = prefs.shops.includes(b.name);
                    return (
                      <button
                        key={b.id}
                        type="button"
                        aria-pressed={on}
                        onClick={() => setPrefs((p) => ({ ...p, shops: on ? p.shops.filter((x) => x !== b.name) : [...p.shops, b.name] }))}
                        className={cn(
                          "inline-flex h-9 items-center gap-2 rounded-full pr-3.5 pl-1.5 text-[13px] transition-colors",
                          on ? "bg-primary/10 text-foreground ring-2 ring-primary" : "bg-card ring-1 ring-border/60 hover:bg-accent/40",
                        )}
                      >
                        <BrandLogo id={b.id} name={b.name} className="size-6 rounded-full" />
                        {b.name}
                      </button>
                    );
                  })}
                </div>
              </Question>
              <Question label="If a brand stops replying, can Reco post about it on X or LinkedIn?">
                <Segmented
                  ariaLabel="Public posts"
                  value={prefs.publicPosts ? "yes" : "no"}
                  options={[
                    { value: "yes", label: "Yes, when needed" },
                    { value: "no", label: "Never" },
                  ]}
                  onChange={(v) => setPrefs((p) => ({ ...p, publicPosts: v === "yes" }))}
                />
              </Question>
              <Question label="How much should Reco do on its own?">
                <div className="grid gap-2 sm:grid-cols-3">
                  {(Object.keys(modeMeta) as AutonomyMode[]).map((m) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => setMode(m)}
                      className={cn("rounded-2xl bg-card p-3.5 text-left transition-colors", mode === m ? "ring-2 ring-primary" : "ring-1 ring-border/60 hover:bg-accent/40")}
                    >
                      <div className="text-[13px] font-medium">{modeMeta[m].label}</div>
                      <div className="mt-1 text-[12px] leading-snug text-muted-foreground">{modeMeta[m].description}</div>
                    </button>
                  ))}
                </div>
              </Question>
            </div>
            <Footer onBack={back} onNext={next} />
          </>
        )}

        {step === "done" && (
          <div className="flex flex-col items-center text-center">
            <span className="pop grad-accent inline-flex size-12 items-center justify-center rounded-2xl">
              <Icon icon={Tick02Icon} className="size-6" strokeWidth={2.2} />
            </span>
            <div className="mt-5 font-serif text-[26px] leading-tight font-medium tracking-[-0.01em]">
              {name.trim() ? `You're all set, ${name.trim().split(" ")[0]}` : "You're all set"}
            </div>
            <p className="mt-2.5 max-w-[360px] text-[14px] leading-relaxed text-muted-foreground">
              Start with one problem. Reco will ask if it needs anything else.
            </p>
            <button type="button" onClick={finish} className="grad-button mt-7 inline-flex h-9 items-center gap-2 rounded-lg px-4 text-[14px] font-medium">
              Start your first case
              <Icon icon={ArrowRight01Icon} className="size-4" />
            </button>
          </div>
        )}
      </div>

      <KeyDialog
        service={keyFor ? { id: keyFor.id, name: keyFor.name, site: keyFor.site ?? "" } : null}
        onClose={() => setKeyFor(null)}
        onChanged={async (last4) => {
          if (keyFor && last4) setKeys((k) => ({ ...k, [keyFor.id]: last4 }));
          setKeyFor(null);
          await reload();
        }}
      />
      <AddProviderDialog
        open={modelFor !== null}
        initial={modelFor || undefined}
        onClose={() => setModelFor(null)}
        onSaved={async () => {
          setModelFor(null);
          await reload();
        }}
      />
    </div>
  );
}

function Question({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="grid gap-2.5">
      <div className="px-0.5 text-[13px] font-medium">{label}</div>
      {children}
    </div>
  );
}

function Heading({ title, sub }: { title: string; sub?: string }) {
  return (
    <div className="mb-6">
      <div className="font-serif text-[24px] leading-tight font-medium tracking-[-0.01em]">{title}</div>
      {sub && <p className="mt-1.5 text-[13.5px] leading-relaxed text-muted-foreground">{sub}</p>}
    </div>
  );
}

function Footer({
  onBack,
  onNext,
  nextLabel = "Continue",
  nextDisabled,
}: {
  onBack: () => void;
  onNext: () => void;
  nextLabel?: string;
  nextDisabled?: boolean;
}) {
  return (
    <div className="mt-8 flex items-center justify-between">
      <Button variant="ghost" className="text-muted-foreground" onClick={onBack}>
        <Icon icon={ArrowLeft01Icon} className="size-4" />
        Back
      </Button>
      <Button size="lg" className="h-9 rounded-lg px-4 text-[14px]" onClick={onNext} disabled={nextDisabled}>
        {nextLabel}
        {!nextDisabled && <Icon icon={ArrowRight01Icon} className="size-4" />}
      </Button>
    </div>
  );
}

function RunCard({
  selected,
  onClick,
  icon,
  title,
  badge,
  lines,
}: {
  selected: boolean;
  onClick: () => void;
  icon: Parameters<typeof Icon>[0]["icon"];
  title: string;
  badge: string;
  lines: ReactNode[];
}) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={selected}
      onClick={onClick}
      className={cn(
        "flex flex-col items-start gap-3 rounded-2xl bg-card p-4 text-left transition-colors",
        selected ? "ring-2 ring-primary" : "ring-1 ring-border/60 hover:bg-accent/40",
      )}
    >
      <div className="flex w-full items-center justify-between">
        <span className={cn("inline-flex size-8 items-center justify-center rounded-lg", selected ? "grad-accent" : "bg-secondary text-foreground")}>
          <Icon icon={icon} className="size-4" />
        </span>
        <span
          className={cn(
            "rounded-full px-2 py-0.5 text-[11px] font-semibold",
            badge === "Free" ? "bg-success/12 text-success" : "bg-secondary text-muted-foreground",
          )}
        >
          {badge}
        </span>
      </div>
      <div className="text-[14.5px] font-medium">{title}</div>
      <ul className="grid gap-1 text-[12.5px] text-muted-foreground">
        {lines.map((l, i) => (
          <li key={i} className="flex items-center gap-2">
            <Icon icon={Tick02Icon} className="size-3.5 text-foreground/50" strokeWidth={2} />
            {l}
          </li>
        ))}
      </ul>
    </button>
  );
}

