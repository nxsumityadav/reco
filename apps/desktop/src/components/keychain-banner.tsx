import { SecurityLockIcon } from "@hugeicons/core-free-icons";
import { useEffect, useState } from "react";
import { Icon } from "@/components/icon";
import { useRunner } from "@/lib/runner";
import { cn } from "@/lib/utils";

/**
 * After an update, macOS may ask before Reco can read its saved keys. Say so plainly instead of
 * showing an app with no models. Appears only if the wait is longer than a moment.
 */
export function KeychainBanner({ className }: { className?: string }) {
  const { keychain } = useRunner();
  const [show, setShow] = useState(false);
  useEffect(() => {
    if (keychain.status !== "loading") return setShow(false);
    const t = setTimeout(() => setShow(true), 1500);
    return () => clearTimeout(t);
  }, [keychain.status]);

  if (keychain.status === "error") {
    return (
      <div className={cn("flex items-start gap-2.5 rounded-xl bg-destructive/10 px-3.5 py-2.5 text-[13px] text-destructive", className)}>
        <Icon icon={SecurityLockIcon} className="mt-0.5 size-4" />
        <span>{keychain.error}</span>
      </div>
    );
  }
  if (!show) return null;
  return (
    <div className={cn("glass arrive flex items-start gap-2.5 rounded-xl px-3.5 py-2.5 text-[13px]", className)}>
      <Icon icon={SecurityLockIcon} className="mt-0.5 size-4 text-primary" />
      <span>
        <span className="font-medium">Waiting for your Keychain.</span>{" "}
        <span className="text-muted-foreground">If macOS asks whether Reco can use its saved keys, click Always Allow.</span>
      </span>
    </div>
  );
}
