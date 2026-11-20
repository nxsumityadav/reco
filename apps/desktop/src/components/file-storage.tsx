import { CloudBackupIcon, Loading03Icon, Refresh01Icon } from "@hugeicons/core-free-icons";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Icon } from "@/components/icon";
import { SecretInput } from "@/components/key-field";
import { Segmented } from "@/components/segmented";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { errorText, isTauri, native } from "@/lib/native";
import { useRunner, type StorageConfig, type StorageStatus } from "@/lib/runner";

const PROVIDERS: { id: StorageConfig["provider"]; label: string; endpoint: string; hint: string }[] = [
  { id: "b2", label: "Backblaze B2", endpoint: "https://s3.us-west-004.backblazeb2.com", hint: "10 GB free. Use the S3 endpoint shown on your bucket and an application key limited to it." },
  { id: "r2", label: "Cloudflare R2", endpoint: "https://<account-id>.r2.cloudflarestorage.com", hint: "10 GB free. Create an R2 API token with Object Read & Write for this bucket." },
  { id: "s3", label: "Other S3", endpoint: "https://", hint: "Any S3-compatible storage." },
];

const mb = (b: number) => (b / (1024 * 1024)).toFixed(b > 100 * 1024 * 1024 ? 0 : 1);

/**
 * File storage: case files mirrored to the user's bucket (Backblaze B2, Cloudflare R2 or S3), so they
 * survive a new Mac. Reco checks it can write, read and delete there before the keys are saved.
 */
export function FileStorageTab({ onSaved }: { onSaved: () => Promise<void> }) {
  const { api } = useRunner();
  const [status, setStatus] = useState<StorageStatus | null>(null);
  const [editing, setEditing] = useState(false);
  const [cfg, setCfg] = useState<StorageConfig>({ provider: "b2", endpoint: PROVIDERS[0].endpoint, bucket: "", keyId: "", secret: "", prefix: "" });
  const [busy, setBusy] = useState<"test" | "sync" | null>(null);

  const load = () => api?.storage().then(setStatus).catch(() => setStatus(null));
  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [api]);

  const save = async () => {
    if (!api) return;
    setBusy("test");
    try {
      const r = await api.storageTest(cfg);
      if (!r.ok) throw new Error(r.error ?? "Couldn't reach the bucket");
      if (!isTauri) throw new Error("Saving keys works in the Reco app.");
      await native.saveServiceKey("storage", JSON.stringify(cfg));
      toast.success("File storage connected", { description: "Reco will copy your case files there." });
      setEditing(false);
      await onSaved();
      setTimeout(() => void load(), 1500);
    } catch (e) {
      toast.error(errorText(e));
    } finally {
      setBusy(null);
    }
  };

  const disconnect = async () => {
    try {
      await native.deleteServiceKey("storage");
      await onSaved();
      setTimeout(() => void load(), 1500);
    } catch (e) {
      toast.error(errorText(e));
    }
  };

  const syncNow = async () => {
    if (!api) return;
    setBusy("sync");
    try {
      setStatus(await api.storageSync());
    } finally {
      setBusy(null);
    }
  };

  const used = status ? `${mb(status.usedBytes)} MB of ${status.limits.storageMb} MB` : "";
  const provider = PROVIDERS.find((p) => p.id === cfg.provider)!;

  if (status?.configured && !editing) {
    return (
      <div className="grid gap-3">
        <div className="flex items-center gap-4 rounded-card bg-card p-4 ring-1 ring-border/70">
          <span className="inline-flex size-10 flex-none items-center justify-center rounded-inner bg-secondary"><Icon icon={CloudBackupIcon} className="size-5" /></span>
          <div className="min-w-0 flex-1">
            <div className="text-[14px] font-medium">{PROVIDERS.find((p) => p.id === status.provider)?.label} · {status.bucket}</div>
            <div className="mt-0.5 text-[13px] text-muted-foreground">
              {status.error ? <span className="text-destructive">{status.error}</span> : `${status.synced} of ${status.total} files backed up · ${used}`}
            </div>
          </div>
          <Button variant="ghost" size="sm" disabled={busy === "sync"} onClick={() => void syncNow()}>
            <Icon icon={busy === "sync" ? Loading03Icon : Refresh01Icon} className={busy === "sync" ? "size-4 animate-spin" : "size-4"} />
            Sync now
          </Button>
          <Button variant="ghost" size="sm" className="text-muted-foreground" onClick={() => void disconnect()}>
            Disconnect
          </Button>
        </div>
        <p className="px-1 text-[12px] text-muted-foreground">Files stay on this Mac too. Free plan: up to {status.limits.fileMb} MB a file, {status.limits.storageMb} MB in all.</p>
      </div>
    );
  }

  return (
    <div className="grid gap-5 rounded-card bg-card p-5 ring-1 ring-border/70">
      <div>
        <div className="text-[14px] font-medium">Back up case files to your own storage</div>
        <p className="mt-1 text-[13px] text-muted-foreground">Reco copies invoices, emails and drafts to a bucket you own, so they survive a new Mac. They never go to Reco's servers.</p>
      </div>
      <Segmented
        value={cfg.provider}
        onChange={(v) => {
          const p = PROVIDERS.find((x) => x.id === v)!;
          setCfg((c) => ({ ...c, provider: p.id, endpoint: p.endpoint }));
        }}
        ariaLabel="Storage provider"
        options={PROVIDERS.map((p) => ({ value: p.id, label: p.label }))}
      />
      <p className="-mt-2 text-[12px] text-muted-foreground">{provider.hint}</p>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="S3 endpoint" className="sm:col-span-2">
          <Input value={cfg.endpoint} onChange={(e) => setCfg({ ...cfg, endpoint: e.target.value.trim() })} placeholder={provider.endpoint} className="h-10 font-mono text-[13px]" />
        </Field>
        <Field label="Bucket">
          <Input value={cfg.bucket} onChange={(e) => setCfg({ ...cfg, bucket: e.target.value.trim() })} placeholder="reco-files" className="h-10" />
        </Field>
        <Field label="Folder (optional)">
          <Input value={cfg.prefix} onChange={(e) => setCfg({ ...cfg, prefix: e.target.value.trim() })} placeholder="sumit" className="h-10" />
        </Field>
        <Field label={cfg.provider === "b2" ? "Key ID" : "Access key ID"}>
          <Input value={cfg.keyId} onChange={(e) => setCfg({ ...cfg, keyId: e.target.value.trim() })} className="h-10 font-mono text-[13px]" autoComplete="off" />
        </Field>
        <Field label={cfg.provider === "b2" ? "Application key" : "Secret access key"}>
          <SecretInput value={cfg.secret} onChange={(v: string) => setCfg({ ...cfg, secret: v.trim() })} />
        </Field>
      </div>
      <div className="flex justify-end gap-2">
        {status?.configured && (
          <Button variant="ghost" onClick={() => setEditing(false)}>
            Cancel
          </Button>
        )}
        <Button disabled={busy === "test" || !cfg.bucket || !cfg.keyId || !cfg.secret || !cfg.endpoint.startsWith("https://")} onClick={() => void save()}>
          {busy === "test" && <Icon icon={Loading03Icon} className="size-4 animate-spin" />}
          Test and save
        </Button>
      </div>
    </div>
  );
}

function Field({ label, className, children }: { label: string; className?: string; children: React.ReactNode }) {
  return (
    <div className={`grid gap-1.5 ${className ?? ""}`}>
      <Label className="text-[13px] font-medium">{label}</Label>
      {children}
    </div>
  );
}
