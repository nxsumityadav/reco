import { SecurityLockIcon } from "@hugeicons/core-free-icons";
import { invoke } from "@tauri-apps/api/core";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Icon } from "@/components/icon";
import { PlacePicker } from "@/components/place-picker";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { errorText, isTauri } from "@/lib/native";
import { useRunner } from "@/lib/runner";
import { Section, SettingsHeader } from "./layout";

const VAULT = [
  { id: "phone", label: "Phone", autoComplete: "tel", placeholder: "98765 43210" },
  { id: "pin_code", label: "PIN code", autoComplete: "postal-code", placeholder: "411001" },
  { id: "address", label: "Address", autoComplete: "street-address", placeholder: "Flat, street, area", wide: true },
] as const;

function Field({ id, label, ...props }: { id: string; label: string } & React.ComponentProps<typeof Input>) {
  return (
    <div className="grid gap-1.5">
      <Label htmlFor={id} className="text-[13px] font-medium">
        {label}
      </Label>
      <Input id={id} className="h-10" {...props} />
    </div>
  );
}

export function ProfileSettings() {
  const { api, state, refresh, reload } = useRunner();
  const p = state?.settings.profile;
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [place, setPlace] = useState({ state: "", city: "" });
  const [vault, setVault] = useState<Record<string, string>>({});
  const [masked, setMasked] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!p) return;
    setName(p.name);
    setEmail(p.email);
    setPlace({ state: p.state, city: p.city });
  }, [p]);
  useEffect(() => {
    if (isTauri) void invoke<Record<string, string>>("vault_status").then(setMasked);
  }, []);

  const initials = (name || "You").split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]!.toUpperCase()).join("");

  return (
    <>
      <SettingsHeader title="Profile" />
      <Section>
        <div className="flex items-center gap-4">
          <span className="inline-flex size-14 items-center justify-center rounded-full bg-primary/12 text-[18px] font-semibold text-primary">{initials}</span>
          <div className="leading-tight">
            <div className="text-[15px] font-medium">{name || "Your name"}</div>
            <div className="mt-0.5 text-[13px] text-muted-foreground">{email || "Your email"}</div>
          </div>
        </div>
        <form
          className="grid gap-4 sm:grid-cols-2"
          onSubmit={async (e) => {
            e.preventDefault();
            if (!api) return;
            setBusy(true);
            try {
              await api.patchSettings({ profile: { name: name.trim(), email: email.trim(), city: place.city.trim(), state: place.state } });
              const changed = Object.entries(vault);
              if (changed.length && isTauri) {
                for (const [field, value] of changed) await invoke("save_vault_field", { field, value });
                setVault({});
                setMasked(await invoke<Record<string, string>>("vault_status"));
                await reload();
              }
              await refresh();
              toast.success("Profile saved");
            } catch (err) {
              toast.error(errorText(err));
            } finally {
              setBusy(false);
            }
          }}
        >
          <Field id="name" label="Full name" value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" />
          <Field id="email" label="Email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" />
          <PlacePicker state={place.state} city={place.city} onChange={setPlace} onPin={(pin) => setVault((v) => ({ ...v, pin_code: pin }))} />
          {VAULT.map((f) => (
            <div key={f.id} className={cn("grid gap-1.5", "wide" in f && "sm:col-span-2")}>
              <Label htmlFor={f.id} className="flex items-center gap-1.5 text-[13px] font-medium">
                {f.label}
                <Tooltip>
                  <TooltipTrigger asChild>
                    <span tabIndex={-1} aria-label="Private" className="inline-flex text-muted-foreground transition-colors hover:text-success">
                      <Icon icon={SecurityLockIcon} className="size-3.5" />
                    </span>
                  </TooltipTrigger>
                  <TooltipContent side="right" className="max-w-[240px] bg-success text-white [&>svg:last-child]:bg-success [&>svg:last-child]:fill-success">
                    Private. Encrypted on this Mac; Reco fills it into forms without its AI ever seeing it.
                  </TooltipContent>
                </Tooltip>
              </Label>
              <Input
                id={f.id}
                className="h-10"
                type={f.id === "phone" ? "tel" : "text"}
                inputMode={f.id === "address" ? undefined : "numeric"}
                autoComplete={f.autoComplete}
                placeholder={masked[f.id] ? `Saved · ${masked[f.id]}` : f.placeholder}
                value={vault[f.id] ?? ""}
                onChange={(e) => setVault((v) => ({ ...v, [f.id]: e.target.value }))}
              />
            </div>
          ))}
          <p className="flex items-center gap-1.5 text-[12px] text-muted-foreground sm:col-span-2">
            <Icon icon={SecurityLockIcon} className="size-3.5 text-success" />
            Phone, PIN code and address are encrypted on this Mac. Reco's AI never sees them.
          </p>
          <div className="flex justify-end sm:col-span-2">
            <Button type="submit" disabled={busy}>
              Save profile
            </Button>
          </div>
        </form>
      </Section>
    </>
  );
}
