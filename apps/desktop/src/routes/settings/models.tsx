import {
  Add01Icon,
  ArrowLeft01Icon,
  CheckmarkCircle02Icon,
  Delete02Icon,
  Loading03Icon,
  Search01Icon,
  SecurityLockIcon,
  Tick02Icon,
} from "@hugeicons/core-free-icons";
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { Icon } from "@/components/icon";
import { BrandLogo } from "@/components/reco";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { providerById, providers, type ProviderDef } from "@/data/providers";
import { errorText, isTauri, native, type ModelInfo, type SavedProvider } from "@/lib/native";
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

  const [openCodePath, setOpenCodePath] = useState<string | null>(null);
  const refresh = () => native.listSavedProviders().then(setSaved).catch(() => setSaved([]));
  useEffect(() => {
    void refresh();
    void native.detectOpenCode().then(setOpenCodePath);
  }, []);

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

      {openCodePath && !saved.some((p) => p.provider === "opencode") && (
        <div className="arrive mb-6 flex items-center gap-3 rounded-2xl bg-card px-4 py-3.5 ring-1 ring-border/60">
          <ProviderMark id="opencode" />
          <div className="min-w-0 flex-1 leading-tight">
            <div className="text-[14px] font-medium">OpenCode is installed</div>
            <div className="mt-0.5 truncate text-[12px] text-muted-foreground">Use your OpenCode key and its models</div>
          </div>
          <Button size="sm" onClick={() => setAdding({ provider: "opencode" })}>
            Connect
          </Button>
        </div>
      )}

      <Section>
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
                    {s.model} · ••••{s.last4}
                  </div>
                </div>
                <Button variant="ghost" size="sm" onClick={() => setAdding({ provider: s.provider })}>
                  Change
                </Button>
                <Button
                  variant="ghost"
                  size="icon-sm"
                  className="text-muted-foreground"
                  aria-label={`Remove ${s.label}`}
                  onClick={async () => {
                    await native.deleteProvider(s.provider);
                    await reload();
                    toast("Key removed");
                    void refresh();
                  }}
                >
                  <Icon icon={Delete02Icon} />
                </Button>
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
          setAdding(null);
          void refresh();
          void reload();
        }}
      />
    </>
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
        apiKey,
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
            {step === "model" && `${models.length} available`}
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
                <Label htmlFor="key" className="text-[13px]">API key</Label>
                <Input
                  id="key"
                  type="password"
                  autoFocus
                  value={apiKey}
                  onChange={(e) => setApiKey(e.target.value)}
                  placeholder={provider.keyHint}
                  spellCheck={false}
                  autoComplete="off"
                 
                />
                {provider.keyUrl && <p className="text-xs text-muted-foreground">{provider.keyUrl}</p>}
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
            <Button variant="ghost" className="text-muted-foreground" onClick={() => setStep(step === "model" ? "key" : "provider")} disabled={busy}>
              <Icon icon={ArrowLeft01Icon} className="size-3.5" />
              Back
            </Button>
          )}
          <div className="ml-auto flex items-center gap-2">
            {step === "model" && (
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
                <Icon icon={SecurityLockIcon} className="size-3.5" />
                Save securely
              </Button>
            )}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
