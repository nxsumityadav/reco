import { BrowserIcon, Delete02Icon, Globe02Icon, Key01Icon, Loading03Icon, Plug01Icon, SecurityLockIcon, Tick02Icon } from "@hugeicons/core-free-icons";
import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { Icon, type IconData } from "@/components/icon";
import { BrandLogo } from "@/components/reco";
import { Segmented } from "@/components/segmented";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { SecretInput } from "@/components/key-field";
import { appConnectors, browserProviders, searchProviders, type KeyedService } from "@/data/connectors";
import { errorText, isTauri, native, openExternal } from "@/lib/native";
import { useRunner } from "@/lib/runner";
import { cn } from "@/lib/utils";
import { SettingsHeader } from "./layout";

type Tab = "apps" | "browser" | "search";
const tabs: { id: Tab; label: string; icon: IconData }[] = [
  { id: "apps", label: "Apps", icon: Plug01Icon },
  { id: "browser", label: "Browser", icon: BrowserIcon },
  { id: "search", label: "Web search", icon: Globe02Icon },
];
const KEYED = ["composio", ...browserProviders.map((b) => b.id), ...searchProviders.map((s) => s.id)].filter((id) => id !== "chrome");

export function ConnectorsSettings() {
  const { reload } = useRunner();
  const [tab, setTab] = useState<Tab>("apps");
  const [keys, setKeys] = useState<Record<string, string>>({});
  const [editing, setEditing] = useState<{ id: string; name: string; site: string } | null>(null);

  const refreshKeys = useCallback(() => native.serviceKeyStatus(KEYED).then(setKeys).catch(() => setKeys({})), []);
  useEffect(() => {
    void refreshKeys();
  }, [refreshKeys]);

  const onKeyChanged = async () => {
    setEditing(null);
    await refreshKeys();
    await reload(); // the runner picks up the new key
  };

  return (
    <>
      <SettingsHeader title="Connectors" />
      <KeysMode />
      <div className="-mx-1 mb-6 overflow-x-auto px-1 pb-1">
        <Segmented
          value={tab}
          onChange={setTab}
          ariaLabel="Connector type"
          options={tabs.map((t) => ({
            value: t.id,
            label: (
              <>
                <Icon icon={t.icon} className="size-3.5" />
                {t.label}
              </>
            ),
          }))}
        />
      </div>

      {tab === "apps" && <AppsTab composioLast4={keys.composio} onEditKey={() => setEditing({ id: "composio", name: "Composio", site: "composio.dev" })} />}
      {tab === "browser" && <ServiceList services={browserProviders} keys={keys} onEdit={setEditing} />}
      {tab === "search" && <ServiceList services={searchProviders} keys={keys} onEdit={setEditing} />}

      <KeyDialog service={editing} last4={editing ? keys[editing.id] : undefined} onClose={() => setEditing(null)} onChanged={onKeyChanged} />
    </>
  );
}

function AppsTab({ composioLast4, onEditKey }: { composioLast4?: string; onEditKey: () => void }) {
  const { api } = useRunner();
  const [conns, setConns] = useState<{ id: string; toolkit: string; status: string }[]>([]);
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!api || !composioLast4) return setConns([]);
    try {
      setConns(await api.apps());
    } catch {
      setConns([]);
    }
  }, [api, composioLast4]);
  useEffect(() => {
    void load();
  }, [load]);

  const connect = async (toolkit: string, name: string) => {
    if (!api) return;
    setBusy(toolkit);
    try {
      const r = await api.connectApp(toolkit);
      if (r.redirectUrl) await openExternal(r.redirectUrl);
      toast(`Finish signing in to ${name} in your browser`);
      // Poll until the connection turns active, for up to 3 minutes.
      for (let i = 0; i < 60; i++) {
        await new Promise((res) => setTimeout(res, 3000));
        const list = await api.apps();
        setConns(list);
        if (list.some((c) => c.toolkit.toLowerCase() === toolkit && c.status === "ACTIVE")) {
          toast.success(`${name} connected`);
          break;
        }
      }
    } catch (e) {
      toast.error(errorText(e));
    } finally {
      setBusy(null);
    }
  };

  return (
    <>
      <ServiceRow
        s={{ id: "composio", name: "Composio", description: composioLast4 ? "Connects your apps securely" : "Needed to connect Gmail, X and more. Free plan, no card.", site: "composio.dev", tags: [] }}
        last4={composioLast4}
        onEdit={onEditKey}
      />
      <div className={cn("mt-4 grid gap-3 sm:grid-cols-2", !composioLast4 && "pointer-events-none opacity-50")}>
        {appConnectors.map((a) => {
          const conn = conns.find((c) => c.toolkit.toLowerCase() === a.toolkit && c.status === "ACTIVE");
          return (
            <div key={a.id} className="lift flex flex-col gap-3 rounded-2xl bg-card p-4 ring-1 ring-border/60">
              <div className="flex items-start gap-3">
                <BrandLogo id={a.id} className="size-9 rounded-[10px]" />
                <div className="min-w-0 flex-1 leading-tight">
                  <div className="text-[14px] font-medium">{a.name}</div>
                  <div className="mt-0.5 truncate text-xs text-muted-foreground">{conn ? "Connected" : a.scopes.join(" · ")}</div>
                </div>
                {conn && <span className="mt-1 size-2 flex-none rounded-full bg-success" aria-label="Connected" />}
              </div>
              <p className="text-[13px] leading-relaxed text-muted-foreground">{a.description}</p>
              <div className="mt-auto flex justify-end">
                {a.status === "soon" || !a.toolkit ? (
                  <span className="text-xs text-muted-foreground">Coming soon</span>
                ) : conn ? (
                  <Button
                    variant="ghost"
                    size="sm"
                    className="text-muted-foreground"
                    onClick={async () => {
                      await api?.disconnectApp(conn.id);
                      await load();
                      toast(`${a.name} disconnected`);
                    }}
                  >
                    Disconnect
                  </Button>
                ) : (
                  <Button variant="outline" size="sm" disabled={busy === a.toolkit} onClick={() => connect(a.toolkit!, a.name)}>
                    {busy === a.toolkit && <Icon icon={Loading03Icon} className="size-3.5 animate-spin" />}
                    {busy === a.toolkit ? "Waiting" : "Connect"}
                  </Button>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </>
  );
}

function ServiceList({ services, keys, onEdit }: { services: KeyedService[]; keys: Record<string, string>; onEdit: (s: KeyedService) => void }) {
  const { state } = useRunner();
  const activeSearch = state?.runner.search;
  return (
    <div className="grid gap-2">
      {services.map((s) => {
        if (s.id === "chrome") {
          const ready = state?.runner.browser === "local";
          return (
            <div key={s.id} className="flex items-center gap-3.5 rounded-2xl bg-card px-4 py-3.5 ring-1 ring-border/60">
              <BrandLogo id="chrome" className="size-9 rounded-[10px]" />
              <div className="min-w-0 flex-1 leading-tight">
                <div className="text-[14px] font-medium">{s.name}</div>
                <div className="mt-1 text-[12px] text-muted-foreground">{ready ? s.description : "Install with: brew install agent-browser && agent-browser install"}</div>
              </div>
              {ready ? <OnBadge /> : <span className="text-[12px] text-muted-foreground">Not installed</span>}
            </div>
          );
        }
        if (s.tags.includes("Cloud")) {
          return <ServiceRow key={s.id} s={{ ...s, description: "Cloud browsers. Coming with Reco Cloud." }} soon />;
        }
        return <ServiceRow key={s.id} s={s} last4={keys[s.id]} active={activeSearch === s.id} onEdit={() => onEdit(s)} />;
      })}
    </div>
  );
}

function OnBadge({ label = "On" }: { label?: string }) {
  return (
    <span className="inline-flex items-center gap-1 rounded-full bg-success/12 px-2 py-0.5 text-[12px] font-medium text-success">
      <Icon icon={Tick02Icon} className="size-3" strokeWidth={2.4} />
      {label}
    </span>
  );
}

function ServiceRow({ s, last4, active, soon, onEdit }: { s: KeyedService; last4?: string; active?: boolean; soon?: boolean; onEdit?: () => void }) {
  return (
    <div className="lift flex items-center gap-3.5 rounded-2xl bg-card px-4 py-3.5 ring-1 ring-border/60">
      <BrandLogo id={s.id} name={s.name} className="size-9 rounded-[10px]" />
      <div className="min-w-0 flex-1 leading-tight">
        <div className="flex items-center gap-2 text-[14px] font-medium">
          <span className="truncate">{s.name}</span>
          {s.tags.slice(0, 1).map((t) => (
            <span key={t} className="flex-none rounded-full bg-secondary px-1.5 py-px text-[10px] font-medium text-secondary-foreground">
              {t}
            </span>
          ))}
        </div>
        <div className="mt-1 truncate text-[12px] text-muted-foreground">{s.description}</div>
      </div>
      {soon ? (
        <span className="text-[12px] text-muted-foreground">Soon</span>
      ) : last4 ? (
        <span className="flex items-center gap-2">
          {active && <OnBadge label="In use" />}
          <Button variant="ghost" size="sm" className="text-muted-foreground" onClick={onEdit}>
            <Icon icon={SecurityLockIcon} className="size-3.5" />
            ••••{last4}
          </Button>
        </span>
      ) : (
        <Button variant="outline" size="sm" onClick={onEdit}>
          <Icon icon={Key01Icon} className="size-3.5" />
          Add key
        </Button>
      )}
    </div>
  );
}

/** Add or remove one service key. The key is tested with the service before it's saved. */
export function KeyDialog({
  service,
  last4,
  onClose,
  onChanged,
}: {
  service: { id: string; name: string; site: string } | null;
  last4?: string;
  onClose: () => void;
  onChanged: (last4: string | null) => void;
}) {
  const [value, setValue] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  // Reset only when a different service opens (the parent re-renders often).
  useEffect(() => {
    setValue("");
    setError("");
  }, [service?.id]);

  return (
    <Dialog open={!!service} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="gap-0 p-0 sm:max-w-[420px]">
        {service && (
          <form
            className="grid gap-5 p-6"
            onSubmit={async (e) => {
              e.preventDefault();
              setBusy(true);
              setError("");
              try {
                const l4 = await native.saveServiceKey(service.id, value);
                toast.success(`${service.name} key works`);
                onChanged(l4);
              } catch (err) {
                setError(errorText(err));
              } finally {
                setBusy(false);
              }
            }}
          >
            <div className="flex items-center gap-3">
              <BrandLogo id={service.id} name={service.name} className="size-10 rounded-xl" />
              <div className="leading-tight">
                <DialogTitle className="text-[16px] font-medium">{service.name}</DialogTitle>
                <DialogDescription className="mt-0.5 text-[13px]">{last4 ? `Saved ••••${last4}` : `Get a key at ${service.site}`}</DialogDescription>
              </div>
            </div>
            <SecretInput autoFocus value={value} onChange={setValue} placeholder={last4 ? "Paste a new key to replace it" : "Paste key"} />
            {!isTauri && <p className="text-[12px] text-muted-foreground">Keys can only be tested and saved in the Mac app.</p>}
            {error && <p className="rounded-lg bg-destructive/10 px-3 py-2 text-[13px] text-destructive">{error}</p>}
            <div className="flex items-center justify-between">
              {last4 ? (
                <Button
                  type="button"
                  variant="ghost"
                  className="text-muted-foreground"
                  onClick={async () => {
                    await native.deleteServiceKey(service.id);
                    toast("Key removed");
                    onChanged(null);
                  }}
                >
                  <Icon icon={Delete02Icon} className="size-3.5" />
                  Remove
                </Button>
              ) : (
                <span className="inline-flex items-center gap-1.5 text-[12px] text-muted-foreground">
                  <Icon icon={SecurityLockIcon} className="size-3.5" />
                  Tested, then stored encrypted
                </span>
              )}
              <Button type="submit" disabled={busy || !value.trim()}>
                {busy && <Icon icon={Loading03Icon} className="size-3.5 animate-spin" />}
                {busy ? "Testing" : "Save"}
              </Button>
            </div>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}

/**
 * Reco Cloud uses Reco's own Composio, Steel browser and search keys, free within daily limits.
 * Those keys live on Reco's servers, so Cloud needs a Reco account; until sign-in ships, your own
 * keys below are what Reco uses.
 */
function KeysMode() {
  const { api, state, refresh } = useRunner();
  const mode = state?.settings.keysMode ?? "cloud";
  const signedIn = false; // Supabase sign-in comes next
  return (
    <div className="mb-8 rounded-2xl bg-secondary/50 p-4">
      <div className="flex flex-wrap items-center gap-3">
        <div className="min-w-0 flex-1">
          <div className="text-[14px] font-medium">Where your connectors come from</div>
          <div className="mt-0.5 text-[13px] text-muted-foreground">
            {mode === "cloud"
              ? "Reco's own Gmail, browser and search connections, free within daily limits."
              : "Your own keys below. Nothing goes through Reco's servers."}
          </div>
        </div>
        <Segmented
          value={mode}
          onChange={async (v) => {
            await api?.patchSettings({ keysMode: v });
            await refresh();
          }}
          ariaLabel="Connector keys"
          options={[
            { value: "cloud", label: "Reco Cloud" },
            { value: "own", label: "Your own keys" },
          ]}
        />
      </div>
      {mode === "cloud" && !signedIn && (
        <p className="mt-3 rounded-xl bg-background/70 px-3 py-2 text-[12px] text-muted-foreground">
          Reco Cloud turns on once you sign in to a Reco account (coming soon). Until then, Reco uses your own keys below.
        </p>
      )}
    </div>
  );
}
