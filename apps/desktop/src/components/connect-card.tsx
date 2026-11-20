import { Loading03Icon, Tick02Icon } from "@hugeicons/core-free-icons";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { Icon } from "@/components/icon";
import { BrandLogo } from "@/components/reco";
import { Button } from "@/components/ui/button";
import { errorText, openExternal } from "@/lib/native";
import { useRunner, type Row } from "@/lib/runner";

type Connect = Extract<Row, { type: "connect" }>;

const NAMES: Record<string, { name: string; logo: string }> = {
  gmail: { name: "Gmail", logo: "gmail" },
  twitter: { name: "X", logo: "x" },
  linkedin: { name: "LinkedIn", logo: "linkedin" },
  reddit: { name: "Reddit", logo: "reddit" },
  googledrive: { name: "Google Drive", logo: "googledrive" },
};

/**
 * Reco needs an app connected (Gmail to read order emails and write to brands, for example).
 * Connect opens the sign-in page; Reco notices when it's done and carries on.
 */
export function ConnectCard({ caseId, row }: { caseId: string; row: Connect }) {
  const { api } = useRunner();
  const app = NAMES[row.toolkit] ?? { name: row.toolkit, logo: row.toolkit };
  const [waiting, setWaiting] = useState(false);
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);
  const pending = row.status === "pending";

  useEffect(() => () => void (timer.current && clearInterval(timer.current)), []);

  const done = async (connected: boolean) => {
    if (timer.current) clearInterval(timer.current);
    setWaiting(false);
    try {
      await api?.connected(caseId, row.id, connected);
    } catch (e) {
      toast.error(errorText(e));
    }
  };

  const connect = async () => {
    if (!api) return;
    try {
      const before = new Set((await api.apps()).filter((a) => a.toolkit === row.toolkit && a.status === "ACTIVE").map((a) => a.id));
      if (before.size) return void done(true); // already connected
      const { redirectUrl } = await api.connectApp(row.toolkit);
      if (redirectUrl) void openExternal(redirectUrl);
      setWaiting(true);
      const t0 = Date.now();
      timer.current = setInterval(async () => {
        const now = await api.apps().catch(() => []);
        if (now.some((a) => a.toolkit === row.toolkit && a.status === "ACTIVE")) void done(true);
        else if (Date.now() - t0 > 5 * 60_000) {
          if (timer.current) clearInterval(timer.current);
          setWaiting(false);
        }
      }, 2000);
    } catch (e) {
      toast.error(errorText(e));
    }
  };

  return (
    <div className="rounded-[22px] bg-secondary/70 p-4 sm:p-5">
      <div className="flex items-center gap-3">
        <BrandLogo id={app.logo} name={app.name} className="size-10 rounded-xl" />
        <div className="min-w-0 flex-1 leading-tight">
          <div className="text-[15px] font-medium">{pending ? `Connect ${app.name}` : row.status === "connected" ? `${app.name} connected` : `${app.name} not connected`}</div>
          {row.reason && <div className="mt-1 text-[13px] text-muted-foreground">{row.reason}</div>}
        </div>
        {row.status === "connected" && <Icon icon={Tick02Icon} className="size-4 text-success" strokeWidth={2.2} />}
      </div>
      {pending && (
        <div className="mt-4 flex items-center gap-2">
          <Button size="sm" className="rounded-lg" onClick={() => void connect()} disabled={waiting}>
            {waiting && <Icon icon={Loading03Icon} className="size-3.5 animate-spin" />}
            {waiting ? "Waiting for you to finish" : `Connect ${app.name}`}
          </Button>
          <Button size="sm" variant="ghost" className="rounded-lg text-muted-foreground" onClick={() => void done(false)}>
            Not now
          </Button>
        </div>
      )}
    </div>
  );
}
