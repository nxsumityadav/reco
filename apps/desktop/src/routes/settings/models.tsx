import {
  Add01Icon,
  ArrowLeft01Icon,
  CheckmarkCircle02Icon,
  Delete02Icon,
  Key01Icon,
  Loading03Icon,
  MoreHorizontalIcon,
  Search01Icon,
  SecurityLockIcon,
  StarIcon,
  Tick02Icon,
} from "@hugeicons/core-free-icons";
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { Icon } from "@/components/icon";
import { GetKeyLink, SecretInput } from "@/components/key-field";
import { BrandLogo } from "@/components/reco";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { providerById, providers, type ProviderDef } from "@/data/providers";
import { errorText, isTauri, native, type ModelInfo, type SavedProvider } from "@/lib/native";
import { forgetModels, modelsFor } from "@/lib/models";
import { useRunner } from "@/lib/runner";
import { cn } from "@/lib/utils";
import { Section, SettingsHeader } from "./layout";

export function ProviderMark({ id, className }: { id: string; className?: string }) {
  if (id === "custom")
    return (
      <span className={cn("inline-flex size-9 flex-none items-center justify-center rounded-[10px] bg-secondary text-foreground", className)}>
        <Icon icon={providerById(id).icon} className="size-[18px]" />
      </span>
    );
  return <BrandLogo id={id} className={cn("size-9 rounded-[10px]", className)} />;
}

export function ModelsSettings() {
  const { reload } = useRunner();
  const [saved, setSaved] = useState<SavedProvider[]>([]);
  const [adding, setAdding] = useState<{ provider?: string } | null>(null);
  const [changing, setChanging] = useState<SavedProvider | null>(null);

  const [openCode, setOpenCode] = useState(false);
  const refresh = () => native.listSavedProviders().then(setSaved).catch(() => setSaved([]));
  useEffect(() => {
    void refresh();
    void native.detectOpenCode().then((p) => setOpenCode(!!p));
  }, []);
  const suggestOpenCode = openCode && !saved.some((s) => s.provider === "opencode-local");

  return (
    <>
      <SettingsHeader
        title="Models"
        action={
          <Button onClick={() => setAdding({})}>
            <Icon icon={Add01Icon} className="size-3.5" strokeWidth={2} />
            Add provider
          </Button>
        }
      />


      <RecoModels />

      <Section>
        {suggestOpenCode && (
          <button
            type="button"
            onClick={() => setAdding({ provider: "opencode-local" })}
            className="lift mb-3 flex w-full items-center gap-3 rounded-xl bg-card px-4 py-3 text-left ring-1 ring-border/60"
          >
            <ProviderMark id="opencode-local" />
            <span className="min-w-0 flex-1 leading-tight">
              <span className="block text-[14px] font-medium">OpenCode is installed</span>
              <span className="mt-0.5 block text-xs text-muted-foreground">Use its free models. No key needed.</span>
            </span>
            <span className="rounded-full bg-primary px-3 py-1 text-[12px] font-medium text-primary-foreground">Use</span>
          </button>
        )}
        {saved.length === 0 ? (
          <div className="grid gap-3">
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              {providers.slice(0, 4).map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => setAdding({ provider: p.id })}
                  className="lift flex flex-col items-start gap-3 rounded-xl bg-card p-3.5 text-left ring-1 ring-border/60"
                >
                  <ProviderMark id={p.id} />
                  <span className="leading-tight">
                    <span className="block text-[13px] font-medium">{p.name}</span>
                    <span className="block text-[11px] text-muted-foreground">{p.note}</span>
                  </span>
                </button>
              ))}
            </div>
          </div>
        ) : (
          <div className="grid gap-2">
            {saved.map((s, i) => (
              <div key={s.provider} className="flex items-center gap-3 rounded-xl bg-card px-4 py-3 ring-1 ring-border/60">
                <ProviderMark id={s.provider} />
                <div className="min-w-0 flex-1 leading-tight">
                  <div className="flex items-center gap-2 text-[14px] font-medium">
                    {s.label}
                    {i === 0 && <span className="rounded-full bg-primary/10 px-1.5 py-px text-[10px] font-semibold text-primary">Default</span>}
                  </div>
                  <div className="mt-0.5 truncate text-xs text-muted-foreground">
                    {s.model}
                    {s.last4 ? ` · ••••${s.last4}` : " · on this Mac"}
                  </div>
                </div>
                <Button variant="ghost" size="sm" onClick={() => setChanging(s)}>
                  Change model
                </Button>
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button variant="ghost" size="icon-sm" className="text-muted-foreground" aria-label={`More for ${s.label}`}>
                      <Icon icon={MoreHorizontalIcon} />
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end" className="w-48 p-1.5">
                    {i > 0 && (
                      <DropdownMenuItem
                        className="rounded-lg"
                        onSelect={async () => {
                          try {
                            await native.setDefaultProvider(s.provider);
                            await refresh();
                            await reload();
                            toast(`${s.label} is now the default`);
                          } catch (e) {
                            toast.error(errorText(e));
                          }
                        }}
                      >
                        <Icon icon={StarIcon} />
                        Make default
                      </DropdownMenuItem>
                    )}
                    {!providerById(s.provider).noKey && (
                      <DropdownMenuItem className="rounded-lg" onSelect={() => setAdding({ provider: s.provider })}>
                        <Icon icon={Key01Icon} />
                        Replace key
                      </DropdownMenuItem>
                    )}
                    <DropdownMenuItem
                      variant="destructive"
                      className="rounded-lg"
                      onSelect={async () => {
                        await native.deleteProvider(s.provider);
                        forgetModels(s.provider);
                        await reload();
                        toast("Removed");
                        void refresh();
                      }}
                    >
                      <Icon icon={Delete02Icon} />
                      Remove
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              </div>
            ))}
          </div>
        )}

      </Section>

      <p className="mt-16 flex items-center justify-center gap-1.5 text-[12px] text-muted-foreground">
        <Icon icon={SecurityLockIcon} className="size-3.5" />
        Keys are tested and stored encrypted
      </p>

      <AddProviderDialog
        open={!!adding}
        initial={adding?.provider}
        onClose={() => setAdding(null)}
        onSaved={() => {
          if (adding?.provider) forgetModels(adding.provider);
          setAdding(null);
          void refresh();
          void reload();
        }}
      />
      <ChangeModelDialog
        saved={changing}
        onClose={() => setChanging(null)}
        onSaved={() => {
          setChanging(null);
          void refresh();
          void reload();
        }}
      />
    </>
  );
}

/** Pick another model for a connected provider, using the key already saved. */
function ChangeModelDialog({ saved, onClose, onSaved }: { saved: SavedProvider | null; onClose: () => void; onSaved: () => void }) {
  const [models, setModels] = useState<ModelInfo[] | null>(null);
  const [model, setModel] = useState("");
  const [query, setQuery] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!saved) return;
    setModels(null);
    setModel(saved.model);
    setQuery("");
    setError("");
    modelsFor(saved.provider)
      .then(setModels)
      .catch((e) => {
        setModels([]);
        setError(errorText(e));
      });
  }, [saved]);

  const filtered = useMemo(() => (models ?? []).filter((m) => `${m.id} ${m.name}`.toLowerCase().includes(query.toLowerCase())), [models, query]);

  const save = async () => {
    if (!saved) return;
    setBusy(true);
    setError("");
    try {
      await native.setProviderModel(saved.provider, model);
      toast.success(`${saved.label} now uses ${model}`);
      onSaved();
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={!!saved} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[85svh] gap-0 overflow-hidden p-0 sm:max-w-[520px]">
        <div className="flex items-center gap-3 px-6 pt-6 pb-3">
          {saved && <ProviderMark id={saved.provider} className="size-8" />}
          <div className="leading-tight">
            <DialogTitle className="text-[16px] font-medium">Change model</DialogTitle>
            <DialogDescription className="mt-0.5 text-[13px]">
              {saved?.label} · {saved?.last4 ? "uses your saved key" : "no key needed"}
            </DialogDescription>
          </div>
        </div>
        <div className="max-h-[56svh] overflow-y-auto px-6 py-3">
          {models === null ? (
            <div className="flex items-center justify-center gap-2 py-10 text-[13px] text-muted-foreground">
              <Icon icon={Loading03Icon} className="size-3.5 animate-spin" />
              Loading models
            </div>
          ) : (
            <div className="grid gap-3">
              {models.length > 8 && (
                <div className="relative">
                  <Icon icon={Search01Icon} className="pointer-events-none absolute top-1/2 left-3 size-3.5 -translate-y-1/2 text-muted-foreground" />
                  <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search models" className="pl-8" autoFocus />
                </div>
              )}
              <div className="grid gap-0.5" role="radiogroup">
                {filtered.map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    role="radio"
                    aria-checked={model === m.id}
                    onClick={() => setModel(m.id)}
                    className={cn("flex items-center gap-3 rounded-lg px-3 py-2 text-left transition-colors hover:bg-accent", model === m.id && "bg-accent")}
                  >
                    <span className="min-w-0 flex-1 leading-tight">
                      <span className="block truncate text-[13px] font-medium">{m.name}</span>
                      {m.name !== m.id && <span className="block truncate text-[11px] text-muted-foreground">{m.id}</span>}
                    </span>
                    {model === m.id && <Icon icon={Tick02Icon} strokeWidth={2} className="text-primary" />}
                  </button>
                ))}
                {models.length > 0 && filtered.length === 0 && <div className="py-6 text-center text-[13px] text-muted-foreground">No models match</div>}
              </div>
            </div>
          )}
          {error && <p className="mt-3 rounded-lg bg-destructive/10 px-3 py-2 text-[13px] text-destructive">{error}</p>}
        </div>
        <div className="flex items-center justify-end gap-2 px-6 pt-3 pb-6">
          <Button variant="ghost" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button onClick={save} disabled={busy || !model || model === saved?.model}>
            {busy && <Icon icon={Loading03Icon} className="size-3.5 animate-spin" />}
            {busy ? "Checking" : "Use this model"}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

type Step = "provider" | "key" | "model";

export function AddProviderDialog({
  open,
  initial,
  onClose,
  onSaved,
}: {
  open: boolean;
  initial?: string;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [step, setStep] = useState<Step>("provider");
  const [provider, setProvider] = useState<ProviderDef | null>(null);
  const [apiKey, setApiKey] = useState("");
  const [baseUrl, setBaseUrl] = useState("");
  const [label, setLabel] = useState("");
  const [models, setModels] = useState<ModelInfo[]>([]);
  const [model, setModel] = useState("");
  const [query, setQuery] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!open) return;
    const p = initial ? providerById(initial) : null;
    setProvider(p);
    setStep(p ? "key" : "provider");
    if (p?.noKey) void loadLocal(p);
    setApiKey("");
    setBaseUrl("");
    setLabel(p?.name ?? "");
    setModels([]);
    setModel("");
    setQuery("");
    setError("");
  }, [open, initial]);

  const filtered = useMemo(
    () => models.filter((m) => `${m.id} ${m.name}`.toLowerCase().includes(query.toLowerCase())),
    [models, query],
  );

  // OpenCode on this Mac: nothing to paste, go straight to its free models.
  const loadLocal = async (p: ProviderDef) => {
    setProvider(p);
    setLabel(p.name);
    setStep("model");
    setModels([]);
    setBusy(true);
    setError("");
    try {
      const list = await native.listModels(p.id);
      setModels(list);
      setModel(list[0]?.id ?? "");
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  };

  const test = async () => {
    if (!provider) return;
    setBusy(true);
    setError("");
    try {
      const list = await native.listModels(provider.id, apiKey, provider.custom ? baseUrl : undefined);
      setModels(list);
      setModel(list[0]?.id ?? "");
      setStep("model");
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  };

  const save = async () => {
    if (!provider || !model) return;
    setBusy(true);
    setError("");
    try {
      await native.saveProvider({
        provider: provider.id,
        label: label.trim() || provider.name,
        apiKey: provider.noKey ? undefined : apiKey,
        baseUrl: provider.custom ? baseUrl : undefined,
        model,
      });
      setApiKey("");
      toast.success(`${label || provider.name} connected`);
      onSaved();
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  };


  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[85svh] gap-0 overflow-hidden p-0 sm:max-w-[520px]">
        <div className="px-6 pt-6 pb-3">
          <DialogTitle className="text-[16px] font-medium">
            {step === "provider" ? "Choose a provider" : step === "key" ? `Connect ${provider?.name}` : "Choose a model"}
          </DialogTitle>
          <DialogDescription className="mt-1 text-[13px]">
            
            {step === "key" && "Reco tests it and lists your models."}
            {step === "model" && (provider?.noKey ? (busy && !models.length ? "Looking for OpenCode…" : "Free models from your OpenCode, no key needed") : `${models.length} available`)}
          </DialogDescription>
        </div>

        <div className="max-h-[56svh] overflow-y-auto px-6 py-3">
          {step === "provider" && (
            <div className="grid gap-2 sm:grid-cols-2">
              {providers.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => {
                    if (p.noKey) return void loadLocal(p);
                    setProvider(p);
                    setLabel(p.custom ? "" : p.name);
                    setStep("key");
                  }}
                  className="lift flex items-center gap-3 rounded-xl bg-card px-3 py-2.5 text-left ring-1 ring-border/60"
                >
                  <ProviderMark id={p.id} className="size-8" />
                  <span className="min-w-0 leading-tight">
                    <span className="block truncate text-[13px] font-medium">{p.name}</span>
                    {p.note && <span className="block truncate text-[11px] text-muted-foreground">{p.note}</span>}
                  </span>
                </button>
              ))}
            </div>
          )}

          {step === "key" && provider && (
            <form
              className="grid gap-4"
              onSubmit={(e) => {
                e.preventDefault();
                void test();
              }}
            >
              {provider.custom && (
                <>
                  <div className="grid gap-1.5">
                    <Label htmlFor="label" className="text-[13px]">Name</Label>
                    <Input id="label" value={label} onChange={(e) => setLabel(e.target.value)} placeholder="e.g. Together, Groq, local Ollama" />
                  </div>
                  <div className="grid gap-1.5">
                    <Label htmlFor="base" className="text-[13px]">Base URL</Label>
                    <Input
                      id="base"
                      value={baseUrl}
                      onChange={(e) => setBaseUrl(e.target.value)}
                      placeholder="https://api.example.com/v1"
                      spellCheck={false}
                      autoComplete="off"
                     
                    />
                    
                  </div>
                </>
              )}
              <div className="grid gap-1.5">
                <div className="flex items-center justify-between">
                  <Label htmlFor="key" className="text-[13px]">API key</Label>
                  <GetKeyLink site={provider.keyUrl} />
                </div>
                <SecretInput autoFocus value={apiKey} onChange={setApiKey} onEnter={() => void test()} placeholder={provider.keyHint} />
              </div>
              {!isTauri && (
                <p className="rounded-lg bg-warning/10 px-3 py-2 text-xs text-foreground">
                  You're in the browser preview. Open the Reco Mac app to test and save keys.
                </p>
              )}
              <button type="submit" hidden />
            </form>
          )}

          {step === "model" && (
            <div className="grid gap-3">
              <div className="relative">
                <Icon icon={Search01Icon} className="pointer-events-none absolute top-1/2 left-3 size-3.5 -translate-y-1/2 text-muted-foreground" />
                <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search models" className="pl-8" autoFocus />
              </div>
              <div className="grid gap-0.5" role="radiogroup">
                {filtered.map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    role="radio"
                    aria-checked={model === m.id}
                    onClick={() => setModel(m.id)}
                    className={cn(
                      "flex items-center gap-3 rounded-lg px-3 py-2 text-left transition-colors hover:bg-accent",
                      model === m.id && "bg-accent",
                    )}
                  >
                    <span className="min-w-0 flex-1 leading-tight">
                      <span className="block truncate text-[13px] font-medium">{m.name}</span>
                      {m.name !== m.id && <span className="block truncate text-[11px] text-muted-foreground">{m.id}</span>}
                    </span>
                    {model === m.id && <Icon icon={Tick02Icon} strokeWidth={2} className="text-primary" />}
                  </button>
                ))}
                {filtered.length === 0 && <div className="py-6 text-center text-[13px] text-muted-foreground">No models match</div>}
              </div>
            </div>
          )}

          {error && <p className="mt-3 rounded-lg bg-destructive/10 px-3 py-2 text-[13px] text-destructive">{error}</p>}
        </div>

        <div className="flex items-center gap-2 px-6 pt-3 pb-6">
          {step !== "provider" && (
            <Button variant="ghost" className="text-muted-foreground" onClick={() => setStep(step === "model" && !provider?.noKey ? "key" : "provider")} disabled={busy}>
              <Icon icon={ArrowLeft01Icon} className="size-3.5" />
              Back
            </Button>
          )}
          <div className="ml-auto flex items-center gap-2">
            {step === "model" && !provider?.noKey && (
              <span className="hidden items-center gap-1.5 text-xs text-success sm:inline-flex">
                <Icon icon={CheckmarkCircle02Icon} className="size-3.5" />
                Verified
              </span>
            )}
            {step === "key" && (
              <Button onClick={test} disabled={busy || !apiKey.trim() || (provider?.custom && !baseUrl.trim())}>
                {busy && <Icon icon={Loading03Icon} className="size-3.5 animate-spin" />}
                {busy ? "Testing" : "Test key"}
              </Button>
            )}
            {step === "model" && (
              <Button onClick={save} disabled={busy || !model}>
                {busy && <Icon icon={Loading03Icon} className="size-3.5 animate-spin" />}
                {!provider?.noKey && <Icon icon={SecurityLockIcon} className="size-3.5" />}
                {provider?.noKey ? "Use OpenCode" : "Save securely"}
              </Button>
            )}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

/** ₹100 a month per user, spent at each model's own price: about ₹3.33 a day. */
const MONTHLY_INR = 100;
const DAILY_INR = Math.round((MONTHLY_INR / 30) * 100) / 100;
/** Reco's models, each shown with its maker's mark. */
const RECO_MODELS = [
  { name: "GLM 5.3 Flash", maker: "zai", label: "Z.ai", note: "Reads photos" },
  { name: "DeepSeek V4.1 Flash", maker: "deepseek", note: "Long cases" },
];

const compact = (n: number) => (n >= 1_000_000 ? `${(n / 1_000_000).toFixed(1)}M` : n >= 1000 ? `${Math.round(n / 1000)}k` : String(n));

/** Reco models: free within a daily allowance in rupees. Off: the providers below, on your own keys. */
function RecoModels() {
  const { api, state, refresh } = useRunner();
  const cloud = (state?.settings.modelsMode ?? "own") === "cloud";
  const u = state?.runner.usage;
  const spent = u?.inr ?? 0;
  const tokens = (u?.input ?? 0) + (u?.output ?? 0);
  const pct = Math.min(100, (spent / DAILY_INR) * 100);
  return (
    <div className="mb-8 rounded-card bg-secondary/50 p-1">
      <label htmlFor="reco-models" className="flex cursor-pointer items-center gap-4 px-3.5 py-2.5">
        <div className="min-w-0 flex-1">
          <div className="text-[14px] font-medium">Reco models</div>
          <div className="mt-0.5 text-[13px] text-muted-foreground">{cloud ? `Free up to ₹${DAILY_INR} a day.` : "Using your own providers below."}</div>
        </div>
        <Switch
          id="reco-models"
          checked={cloud}
          onCheckedChange={async (on) => {
            await api?.patchSettings({ modelsMode: on ? "cloud" : "own" });
            await refresh();
          }}
        />
      </label>
      {cloud && (
        <div className="rounded-[calc(var(--radius-card)-4px)] bg-card p-3.5 animate-in fade-in slide-in-from-top-1 duration-200">
          <div className="flex items-baseline justify-between text-[13px]">
            <span className="font-medium">Today</span>
            <span className="text-muted-foreground tabular-nums">
              ₹{spent.toFixed(2)} of ₹{DAILY_INR} · {compact(tokens)} tokens
            </span>
          </div>
          <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-secondary">
            <div className={cn("h-full rounded-full transition-[width] duration-500", pct >= 90 ? "bg-destructive" : "bg-primary")} style={{ width: `${pct}%` }} />
          </div>
          <div className="mt-3.5 grid gap-1 sm:grid-cols-2">
            {RECO_MODELS.map((m) => (
              <div key={m.name} className="flex items-center gap-2.5 rounded-inner px-1.5 py-1.5">
                <BrandLogo id={m.maker} name={m.label} className="size-6 rounded-[7px]" />
                <span className="truncate text-[13.5px]">{m.name}</span>
                <span className="ml-auto flex-none text-[12px] text-muted-foreground">{m.note}</span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
