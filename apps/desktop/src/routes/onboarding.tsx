import { ArrowLeft01Icon, ArrowRight01Icon, CloudIcon, ComputerIcon, Key01Icon, Tick02Icon } from "@hugeicons/core-free-icons";
import { useEffect, useState, type ReactNode } from "react";
import { useNavigate } from "react-router";
import { toast } from "sonner";
import { Icon } from "@/components/icon";
import { BrandLogo, Logo } from "@/components/reco";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { AutonomyMode } from "@/lib/store";
import { errorText, native } from "@/lib/native";
import { KeychainBanner } from "@/components/keychain-banner";
import { useRunner } from "@/lib/runner";
import { KeyDialog } from "@/routes/settings/connectors";
import { AddProviderDialog } from "@/routes/settings/models";
import { modeMeta, useStore } from "@/lib/store";
import { cn } from "@/lib/utils";


type SlotKey = "model" | "search" | "browser" | "apps";
type Step = "welcome" | "mode" | SlotKey | "you" | "done";
const order: Step[] = ["welcome", "mode", "model", "search", "browser", "apps", "you", "done"];

interface Choice {
  id: string; //       logo / keychain id
  name: string;
  limit: string; //    what the free tier gives you
  needsKey: boolean;
  site?: string;
}

/** Best free option per slot, with honest limits. The first in each list is recommended. */
const slots: { key: SlotKey; title: string; sub: string; options: Choice[]; optional?: boolean }[] = [
  {
    key: "model",
    title: "Pick an AI model",
    sub: "This is Reco's brain. Your key is tested, then kept in your Keychain.",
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
    options: [{ id: "composio", name: "Composio", limit: "Free plan · no card needed", needsKey: true, site: "composio.dev" }],
  },
];

export function OnboardingRoute() {
  const navigate = useNavigate();
  const { mode, setMode } = useStore();
  const [step, setStep] = useState<Step>("welcome");
  const [runOn, setRunOn] = useState<"local" | "cloud">("local");
  const [picked, setPicked] = useState<Record<string, string>>(() => Object.fromEntries(slots.map((s) => [s.key, s.options[0].id])));
  const { api, state, refresh, reload } = useRunner();
  const [keys, setKeys] = useState<Record<string, string>>({});
  const [keyFor, setKeyFor] = useState<Choice | null>(null);
  const [modelFor, setModelFor] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [city, setCity] = useState("");

  useEffect(() => {
    void native.serviceKeyStatus(["tinyfish", "firecrawl", "composio"]).then(setKeys);
  }, []);

  const i = order.indexOf(step);
  const next = () => setStep(order[Math.min(i + 1, order.length - 1)]);
  const back = () => setStep(order[Math.max(i - 1, 0)]);
  const finish = async () => {
    try {
      if (!api) throw new Error("Reco is still starting. Try again in a moment.");
      await api.patchSettings({ onboarded: true, profile: { name: name.trim(), city: city.trim(), email: state?.settings.profile.email ?? "" } });
      await refresh();
    } catch (e) {
      // Don't pretend setup finished if Reco couldn't save it.
      toast.error("Couldn't finish setup", { description: errorText(e) });
      return;
    }
    navigate("/", { replace: true });
  };

  const models = state?.runner.models.map((m) => m.provider) ?? [];
  const ready = (c: Choice) =>
    c.id === "chrome" ? state?.runner.browser === "local" : slots[0].options.some((o) => o.id === c.id) ? models.includes(c.id) : !c.needsKey || !!keys[c.id];
  const choiceFor = (slot: (typeof slots)[number]) => slot.options.find((o) => o.id === picked[slot.key]) ?? slot.options[0];


  return (
    <div data-tauri-drag-region className="relative flex h-svh flex-col items-center overflow-y-auto bg-background px-6">
      {step !== "welcome" && step !== "done" && (
        <div className="fixed top-0 inset-x-0 z-10 flex h-14 items-center justify-center gap-1.5" aria-hidden>
          {order.slice(1, -1).map((s) => (
            <span key={s} className={cn("h-1.5 rounded-full transition-all duration-300", s === step ? "w-5 bg-foreground/70" : "w-1.5 bg-foreground/15")} />
          ))}
        </div>
      )}

      <KeychainBanner className="fixed top-14 left-1/2 z-20 w-[min(560px,90%)] -translate-x-1/2" />
      <div key={step} className="arrive flex w-full max-w-[560px] flex-1 flex-col justify-center py-20">
        {step === "welcome" && (
          <div className="flex flex-col items-center text-center">
            <Logo className="pop size-16" />
            <div className="mt-8 font-serif text-[40px] leading-[1.1] font-medium tracking-[-0.02em]">Get brands to make it right</div>
            <p className="mt-4 max-w-[400px] text-[16px] leading-relaxed text-muted-foreground">
              Tell Reco what went wrong with a purchase. It gathers the proof, writes to the brand and keeps going until it's sorted.
            </p>
            <Button size="lg" className="mt-10 h-11 rounded-xl px-6 text-[15px]" onClick={next}>
              Get started
              <Icon icon={ArrowRight01Icon} className="size-4" />
            </Button>
          </div>
        )}

        {step === "mode" && (
          <>
            <Heading title="Where should Reco run?" />
            <div className="grid gap-3 sm:grid-cols-2">
              <RunCard
                selected={runOn === "local"}
                onClick={() => setRunOn("local")}
                icon={ComputerIcon}
                title="On this Mac"
                badge="Free"
                lines={["Your own models and keys", "Everything stays on your Mac", "Works while your Mac is awake"]}
              />
              <RunCard
                selected={runOn === "cloud"}
                onClick={() => setRunOn("cloud")}
                icon={CloudIcon}
                title="Reco Cloud"
                badge="Soon"
                lines={["Models and browser included", "Keeps working around the clock", "Approve from any device"]}
              />
            </div>
            <Footer onBack={back} onNext={next} nextLabel={runOn === "cloud" ? "Join the waitlist" : "Continue"} />
          </>
        )}

        {slots.map(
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
                          "flex cursor-pointer flex-col items-start gap-4 rounded-[20px] bg-card p-5 transition-colors",
                          sel ? "ring-2 ring-primary" : "ring-1 ring-border/60 hover:bg-accent/40",
                        )}
                      >
                        <div className="flex w-full items-start justify-between gap-3">
                          <BrandLogo id={c.id} name={c.name} className="size-11 rounded-xl" />
                          {ok ? (
                            <span className="inline-flex h-8 items-center gap-1 rounded-full bg-success/12 px-2.5 text-[12px] font-medium text-success">
                              <Icon icon={Tick02Icon} className="size-3.5" strokeWidth={2.2} />
                              Ready
                            </span>
                          ) : c.id === "chrome" ? (
                            <span className="inline-flex h-8 items-center text-[12px] text-muted-foreground">Not installed</span>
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
                              <Icon icon={Key01Icon} className="size-3.5" />
                              Add key
                            </Button>
                          )}
                        </div>
                        <div className="leading-tight">
                          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                            <span className="text-[16px] font-medium">{c.name}</span>
                            {idx === 0 && <span className="rounded-full bg-primary/10 px-2 py-0.5 text-[11px] font-semibold text-primary">Recommended</span>}
                          </div>
                          <div className="mt-1.5 text-[13px] text-muted-foreground">{c.limit}</div>
                        </div>
                      </div>
                    );
                  })}
                </div>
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
            <Heading title="A little about you" sub="Used when Reco writes to brands. Your phone and address can be added later, encrypted." />
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="grid gap-1.5">
                <Label htmlFor="ob-name" className="text-[13px]">Your name</Label>
                <Input id="ob-name" value={name} onChange={(e) => setName(e.target.value)} placeholder="Full name" autoFocus className="h-10" />
              </div>
              <div className="grid gap-1.5">
                <Label htmlFor="ob-city" className="text-[13px]">City</Label>
                <Input id="ob-city" value={city} onChange={(e) => setCity(e.target.value)} placeholder="e.g. Pune" className="h-10" />
              </div>
            </div>
            <div className="mt-8 mb-2 px-1 text-[13px] font-medium">How much should Reco do on its own?</div>
            <div className="grid gap-2 sm:grid-cols-3">
              {(Object.keys(modeMeta) as AutonomyMode[]).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setMode(m)}
                  className={cn(
                    "rounded-2xl bg-card p-3.5 text-left transition-colors",
                    mode === m ? "ring-2 ring-primary" : "ring-1 ring-border/60 hover:bg-accent/40",
                  )}
                >
                  <div className="text-[13px] font-medium">{modeMeta[m].label}</div>
                  <div className="mt-1 text-[12px] leading-snug text-muted-foreground">{modeMeta[m].description}</div>
                </button>
              ))}
            </div>
            <Footer onBack={back} onNext={next} nextDisabled={!name.trim()} />
          </>
        )}

        {step === "done" && (
          <div className="flex flex-col items-center text-center">
            <span className="pop grad-accent inline-flex size-16 items-center justify-center rounded-[20px]">
              <Icon icon={Tick02Icon} className="size-7" strokeWidth={2.2} />
            </span>
            <div className="mt-7 font-serif text-[34px] leading-tight font-medium tracking-[-0.01em]">
              {name.trim() ? `You're all set, ${name.trim().split(" ")[0]}` : "You're all set"}
            </div>
            <p className="mt-3 max-w-[380px] text-[15px] leading-relaxed text-muted-foreground">
              Start with one problem. Reco will ask if it needs anything else.
            </p>
            <button type="button" onClick={finish} className="grad-button mt-9 inline-flex h-11 items-center gap-2 rounded-xl px-6 text-[15px] font-medium">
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

function Heading({ title, sub }: { title: string; sub?: string }) {
  return (
    <div className="mb-8">
      <div className="font-serif text-[32px] leading-tight font-medium tracking-[-0.01em]">{title}</div>
      {sub && <p className="mt-2 text-[15px] leading-relaxed text-muted-foreground">{sub}</p>}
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
    <div className="mt-10 flex items-center justify-between">
      <Button variant="ghost" className="text-muted-foreground" onClick={onBack}>
        <Icon icon={ArrowLeft01Icon} className="size-4" />
        Back
      </Button>
      <Button size="lg" className="h-10 rounded-xl px-5" onClick={onNext} disabled={nextDisabled}>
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
        "flex flex-col items-start gap-4 rounded-[20px] bg-card p-5 text-left transition-colors",
        selected ? "ring-2 ring-primary" : "ring-1 ring-border/60 hover:bg-accent/40",
      )}
    >
      <div className="flex w-full items-center justify-between">
        <span className={cn("inline-flex size-10 items-center justify-center rounded-xl", selected ? "grad-accent" : "bg-secondary text-foreground")}>
          <Icon icon={icon} className="size-5" />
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
      <div className="text-[16px] font-medium">{title}</div>
      <ul className="grid gap-1.5 text-[13px] text-muted-foreground">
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

