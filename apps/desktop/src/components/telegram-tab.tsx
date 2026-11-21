import { Copy01Icon, Loading03Icon, MoreHorizontalIcon } from "@hugeicons/core-free-icons";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Icon } from "@/components/icon";
import { BrandLogo } from "@/components/reco";
import { GetKeyLink, SecretInput } from "@/components/key-field";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Segmented } from "@/components/segmented";
import { errorText, isTauri, native, openExternal } from "@/lib/native";
import { useRunner, type TelegramStatus } from "@/lib/runner";
import { Row } from "@/routes/settings/layout";

/**
 * Reco in Telegram: the person's own bot (from @BotFather), linked to their chat with a code.
 * Questions, approvals and plans arrive there with buttons; replies reach the case.
 */
export function TelegramTab({ last4, onSaved }: { last4?: string; onSaved: () => Promise<void> }) {
  const { api } = useRunner();
  const [status, setStatus] = useState<TelegramStatus | null>(null);
  const [token, setToken] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const load = () => api?.telegram().then(setStatus).catch(() => setStatus(null));
  useEffect(() => {
    void load();
    // Watch for the pairing to land while the code is on screen.
    const t = setInterval(() => void load(), 3000);
    return () => clearInterval(t);
  }, [api]);

  const save = async () => {
    setBusy(true);
    setError("");
    try {
      await native.saveServiceKey("telegram", token.trim());
      setToken("");
      await onSaved(); // the runner restarts with the bot
      await load();
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  };

  const remove = async () => {
    await api?.telegramUnpair().catch(() => {});
    await native.deleteServiceKey("telegram");
    toast("Telegram disconnected");
    await onSaved();
    await load();
  };

  const card = "rounded-2xl bg-card p-4 ring-1 ring-border/60";

  // 1. No bot yet.
  if (!last4 || !status?.configured) {
    return (
      <div className="grid gap-4">
        <div className={card}>
          <div className="flex items-center gap-3">
            <BrandLogo id="telegram" name="Telegram" className="size-9 rounded-[10px]" />
            <div className="leading-tight">
              <div className="text-[14px] font-medium">Reco in Telegram</div>
              <div className="mt-1 text-[12.5px] text-muted-foreground">Get Reco's questions and approvals on your phone, and answer with a tap.</div>
            </div>
          </div>
          <ol className="mt-4 grid gap-1.5 text-[13px] text-muted-foreground">
            <li>
              1. Open{" "}
              <button type="button" className="font-medium text-primary hover:opacity-80" onClick={() => void openExternal("https://t.me/BotFather")}>
                @BotFather
              </button>{" "}
              in Telegram and send <span className="font-mono text-foreground">/newbot</span>.
            </li>
            <li>2. Pick any name, then a username ending in "bot".</li>
            <li>3. Copy the token it gives you and paste it here.</li>
          </ol>
          <div className="mt-4 flex items-center justify-between">
            <span className="text-[13px] font-medium">Bot token</span>
            <GetKeyLink site="t.me/BotFather" />
          </div>
          <div className="mt-1.5 flex gap-2">
            <SecretInput value={token} onChange={setToken} onEnter={() => void save()} placeholder="123456789:AAH…" />
            <Button className="h-10 rounded-[10px] px-4" disabled={busy || !token.trim() || !isTauri} onClick={() => void save()}>
              {busy && <Icon icon={Loading03Icon} className="size-3.5 animate-spin" />}
              {busy ? "Checking" : "Connect"}
            </Button>
          </div>
          {error && <p className="mt-2 text-[12.5px] text-destructive">{error}</p>}
          <p className="mt-3 text-[12px] text-muted-foreground">Updates go through Telegram to your chat only. Others who find the bot are ignored.</p>
        </div>
      </div>
    );
  }

  // 2. Bot added, chat not linked yet.
  if (!status.chat) {
    return (
      <div className={card}>
        <div className="flex items-center gap-3">
          <BrandLogo id="telegram" name="Telegram" className="size-9 rounded-[10px]" />
          <div className="min-w-0 flex-1 leading-tight">
            <div className="text-[14px] font-medium">Link your chat</div>
            <div className="mt-1 text-[12.5px] text-muted-foreground">
              Open {status.bot ? `@${status.bot}` : "your bot"} and send it this code.
            </div>
          </div>
          {status.bot && (
            <Button variant="secondary" size="sm" onClick={() => void openExternal(`https://t.me/${status.bot}?start=${status.code}`)}>
              Open bot
            </Button>
          )}
        </div>
        <div className="mt-4 flex items-center justify-center gap-2">
          <span className="rounded-xl bg-secondary px-4 py-2 font-mono text-[22px] font-medium tracking-[0.25em] tabular-nums">{status.code}</span>
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label="Copy code"
            onClick={() => {
              void navigator.clipboard.writeText(status.code ?? "");
              toast("Code copied");
            }}
          >
            <Icon icon={Copy01Icon} className="size-3.5" />
          </Button>
        </div>
        <p className="mt-3 flex items-center justify-center gap-1.5 text-[12px] text-muted-foreground">
          <Icon icon={Loading03Icon} className="size-3 animate-spin" /> Waiting for the code
        </p>
        {status.error && <p className="mt-2 text-center text-[12.5px] text-destructive">{status.error}</p>}
        <div className="mt-3 text-center">
          <button type="button" onClick={() => void remove()} className="text-[12px] text-muted-foreground hover:text-foreground">
            Use a different bot
          </button>
        </div>
      </div>
    );
  }

  // 3. Linked.
  return <LinkedCard status={status} onDisconnect={() => void remove()} onChanged={() => void load()} />;
}

/** Linked: the bot as a connector row, and one setting for what reaches the chat. */
function LinkedCard({ status, onDisconnect, onChanged }: { status: TelegramStatus; onDisconnect: () => void; onChanged: () => void }) {
  const { api } = useRunner();
  const level = (status.level ?? "all") as "all" | "needs_me";

  const test = async () => {
    try {
      await api?.telegramTest();
      toast.success("Test message sent");
    } catch (e) {
      toast.error(errorText(e));
    }
  };

  return (
    <div className="grid gap-6">
      <div className="lift flex items-center gap-3.5 rounded-2xl bg-card px-4 py-3.5 ring-1 ring-border/60">
        <BrandLogo id="telegram" name="Telegram" className="size-9 rounded-[10px]" />
        <div className="min-w-0 flex-1 leading-tight">
          <div className="flex items-center gap-2 text-[14px] font-medium">
            <span className="truncate">{status.bot ? `@${status.bot}` : "Telegram"}</span>
            <span className="size-1.5 flex-none rounded-full bg-success" aria-label="Linked" />
          </div>
          <div className="mt-1 truncate text-[12px] text-muted-foreground">Sending to {status.chat}</div>
        </div>
        {status.bot && (
          <Button variant="ghost" size="sm" className="text-muted-foreground" onClick={() => void openExternal(`https://t.me/${status.bot}`)}>
            Open
          </Button>
        )}
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="ghost" size="icon-sm" className="text-muted-foreground" aria-label="More">
              <Icon icon={MoreHorizontalIcon} />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-48">
            <DropdownMenuItem onSelect={() => void test()}>Send a test message</DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem className="text-destructive focus:text-destructive" onSelect={onDisconnect}>
              Disconnect
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>

      <Row
        label="What to send"
        hint={level === "all" ? "Updates, and anything that needs you" : "Questions, approvals and brand replies"}
        control={
          <Segmented
            size="sm"
            ariaLabel="What to send to Telegram"
            value={level}
            options={[
              { value: "all", label: "Everything" },
              { value: "needs_me", label: "Needs me" },
            ]}
            onChange={async (v) => {
              await api?.telegramLevel(v);
              onChanged();
            }}
          />
        }
      />
      {status.error && <p className="text-[12.5px] text-destructive">{status.error}</p>}
    </div>
  );
}
