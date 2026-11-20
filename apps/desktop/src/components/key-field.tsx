import { LinkSquare02Icon, Loading03Icon, Tick02Icon, ViewIcon, ViewOffSlashIcon } from "@hugeicons/core-free-icons";
import { useState } from "react";
import { Icon } from "@/components/icon";
import { Button } from "@/components/ui/button";
import { errorText, openExternal } from "@/lib/native";
import { cn } from "@/lib/utils";

/** The page where each service hands out keys, so "Get a key" lands on the right screen. */
const KEY_PAGES: Record<string, string> = {
  "console.anthropic.com": "https://console.anthropic.com/settings/keys",
  "platform.openai.com": "https://platform.openai.com/api-keys",
  "aistudio.google.com": "https://aistudio.google.com/app/apikey",
  "openrouter.ai": "https://openrouter.ai/settings/keys",
  "platform.deepseek.com": "https://platform.deepseek.com/api_keys",
  "console.mistral.ai": "https://console.mistral.ai/api-keys",
  "firecrawl.dev": "https://www.firecrawl.dev/app/api-keys",
  "exa.ai": "https://dashboard.exa.ai/api-keys",
  "tavily.com": "https://app.tavily.com",
  "steel.dev": "https://app.steel.dev",
};
export const keyPage = (site: string) => KEY_PAGES[site] ?? `https://${site}`;

/** "Get a key ↗": opens the service's key page in the person's own browser. Sits on the label's row. */
export function GetKeyLink({ site, className }: { site?: string; className?: string }) {
  if (!site) return null;
  return (
    <button
      type="button"
      title={site}
      onClick={() => void openExternal(keyPage(site))}
      className={cn("inline-flex items-center gap-1 text-[12px] font-medium text-primary transition-opacity hover:opacity-80", className)}
    >
      Get a key
      <Icon icon={LinkSquare02Icon} className="size-3.5" />
    </button>
  );
}

/** A key input with a show/hide toggle. */
export function SecretInput({
  value,
  onChange,
  placeholder,
  autoFocus,
  onEnter,
  className,
}: {
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  autoFocus?: boolean;
  onEnter?: () => void;
  className?: string;
}) {
  const [show, setShow] = useState(false);
  return (
    <div className={cn("relative min-w-0 flex-1", className)}>
      <input
        type={show ? "text" : "password"}
        value={value}
        autoFocus={autoFocus}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter") {
            e.preventDefault();
            onEnter?.();
          }
        }}
        placeholder={placeholder}
        autoComplete="off"
        spellCheck={false}
        className="h-10 w-full rounded-[10px] bg-transparent pr-10 pl-3 text-[14px] ring-1 ring-input outline-none placeholder:text-muted-foreground focus:ring-2 focus:ring-ring/50"
      />
      <button
        type="button"
        aria-label={show ? "Hide key" : "Show key"}
        onClick={() => setShow((s) => !s)}
        className="absolute top-1/2 right-1.5 inline-flex size-7 -translate-y-1/2 items-center justify-center rounded-md text-muted-foreground hover:text-foreground"
      >
        <Icon icon={show ? ViewOffSlashIcon : ViewIcon} className="size-4" />
      </button>
    </div>
  );
}

/**
 * Paste a key, view it if you want, then Test and save. The key is tested for real before it's
 * stored; once saved, the field shows the last 4 characters.
 */
export function KeyField({
  name,
  site,
  saved,
  onSave,
  autoFocus,
  placeholder,
}: {
  name: string;
  placeholder?: string;
  /** Where to get a key, e.g. "tinyfish.ai". */
  site?: string;
  /** Last 4 characters once saved. */
  saved?: string | null;
  /** Tests and stores the key; throws with a readable message if it doesn't work. */
  onSave: (key: string) => Promise<void>;
  autoFocus?: boolean;
}) {
  const [value, setValue] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [replacing, setReplacing] = useState(false);

  const save = async () => {
    const key = value.trim();
    if (!key || busy) return;
    setBusy(true);
    setError("");
    try {
      await onSave(key);
      setValue("");
      setReplacing(false);
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  };

  if (saved && !replacing) {
    return (
      <div className="flex h-10 items-center gap-2 rounded-[10px] bg-success/10 px-3 text-[13px]">
        <Icon icon={Tick02Icon} strokeWidth={2.2} className="size-4 text-success" />
        <span className="font-medium text-success">{name} key works</span>
        <span className="text-muted-foreground">••••{saved}</span>
        <button type="button" onClick={() => setReplacing(true)} className="ml-auto text-[12px] text-muted-foreground hover:text-foreground">
          Replace
        </button>
      </div>
    );
  }

  return (
    <div className="grid gap-2">
      <div className="flex items-center gap-2">
        <SecretInput value={value} onChange={setValue} onEnter={save} autoFocus={autoFocus} placeholder={placeholder ?? `Paste your ${name} key`} />
        {/* Empty field: the button gets you a key. Once something's pasted, it tests and saves it. */}
        {site && !value.trim() && !busy ? (
          <Button variant="secondary" onClick={() => void openExternal(keyPage(site))} className="h-10 rounded-[10px] px-4" title={site}>
            Get a key
            <Icon icon={LinkSquare02Icon} className="size-3.5" />
          </Button>
        ) : (
          <Button onClick={save} disabled={busy || !value.trim()} className="h-10 rounded-[10px] px-4">
            {busy && <Icon icon={Loading03Icon} className="size-3.5 animate-spin" />}
            {busy ? "Testing" : "Test and save"}
          </Button>
        )}
      </div>
      {error && <p className="px-0.5 text-[13px] text-destructive">{error}</p>}
    </div>
  );
}
