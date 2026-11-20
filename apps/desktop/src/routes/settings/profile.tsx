import { InformationCircleIcon, SecurityLockIcon } from "@hugeicons/core-free-icons";
import { invoke } from "@tauri-apps/api/core";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Icon } from "@/components/icon";
import { PlacePicker } from "@/components/place-picker";
import { useNavigate } from "react-router";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { errorText, isTauri } from "@/lib/native";
import { useRunner } from "@/lib/runner";
import { Section, SettingsHeader } from "./layout";

const VAULT = [
  { id: "phone", label: "Phone", autoComplete: "tel" },
  { id: "pin_code", label: "PIN code", autoComplete: "postal-code" },
  { id: "address", label: "Address", autoComplete: "street-address", wide: true },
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
  const [confirm, setConfirm] = useState(false);
  const navigate = useNavigate();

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
          <PlacePicker state={place.state} city={place.city} onChange={setPlace} />
          <div className="grid gap-4 rounded-2xl bg-secondary/50 p-4 sm:col-span-2 sm:grid-cols-2">
            <div className="flex items-center gap-2 text-[13px] font-medium sm:col-span-2">
              <Icon icon={SecurityLockIcon} className="size-4 text-primary" />
              Private
              <Tooltip>
                <TooltipTrigger asChild>
                  <button type="button" aria-label="About private details" className="inline-flex size-5 items-center justify-center rounded-full text-muted-foreground transition-colors hover:text-success">
                    <Icon icon={InformationCircleIcon} className="size-3.5" />
                  </button>
                </TooltipTrigger>
                <TooltipContent side="right" className="max-w-[240px] bg-success text-white [&>svg:last-child]:bg-success [&>svg:last-child]:fill-success">
                  Encrypted on this Mac. Reco fills these into forms without its AI ever seeing them.
                </TooltipContent>
              </Tooltip>
            </div>
            {VAULT.map((f) => (
              <div key={f.id} className={"wide" in f ? "sm:col-span-2" : undefined}>
                <Field
                  id={f.id}
                  label={f.label}
                  type="password"
                  autoComplete={f.autoComplete}
                  placeholder={masked[f.id] ?? (f.id === "address" ? "Flat, street, area" : "")}
                  value={vault[f.id] ?? ""}
                  onChange={(e) => setVault((v) => ({ ...v, [f.id]: e.target.value }))}
                />
              </div>
            ))}
          </div>
          <div className="flex justify-end sm:col-span-2">
            <Button type="submit" disabled={busy}>
              Save profile
            </Button>
          </div>
        </form>
      </Section>
      <div className="flex justify-center pt-10">
        <Button variant="ghost" className="text-destructive hover:bg-destructive/10 hover:text-destructive" onClick={() => setConfirm(true)}>
          Delete account and data
        </Button>
      </div>
      <Dialog open={confirm} onOpenChange={setConfirm}>
        <DialogContent className="gap-0 p-0 sm:max-w-[420px]" showCloseButton={false}>
          <div className="p-6">
            <DialogTitle className="text-[16px] font-medium">Delete everything?</DialogTitle>
            <DialogDescription className="mt-2 text-[13px] leading-relaxed">
              Every case, file and memory on this Mac, plus your saved keys and private details. Emails and posts already sent stay where they are. This can't be undone.
            </DialogDescription>
            <div className="mt-6 flex justify-end gap-2">
              <Button variant="ghost" onClick={() => setConfirm(false)}>
                Cancel
              </Button>
              <Button
                className="bg-destructive text-white hover:bg-[color-mix(in_oklch,var(--destructive),black_10%)]"
                disabled={busy}
                onClick={async () => {
                  setBusy(true);
                  try {
                    await api?.deleteAll();
                    if (isTauri) await invoke("delete_all_keys");
                    await reload();
                    setConfirm(false);
                    navigate("/welcome", { replace: true });
                    toast("Everything was deleted");
                  } catch (err) {
                    toast.error(errorText(err));
                  } finally {
                    setBusy(false);
                  }
                }}
              >
                Delete everything
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
