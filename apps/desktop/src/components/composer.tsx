import { ArrowDown01Icon, ArrowUp02Icon, Attachment01Icon, Cancel01Icon, Loading03Icon, Mic01Icon, Search01Icon, StopIcon, Tick02Icon } from "@hugeicons/core-free-icons";
import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router";
import { fileIcon } from "@/components/file-preview";
import { Icon } from "@/components/icon";
import { BrandLogo, modelMaker } from "@/components/reco";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuGroup, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { parseChoice, useAllModels } from "@/lib/models";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { dictationLocale, useDictation } from "@/lib/dictation";
import { isTauri } from "@/lib/native";
import { useRunner } from "@/lib/runner";
import { modeMeta, useStore, type AutonomyMode } from "@/lib/store";
import { cn } from "@/lib/utils";

export function ModePicker() {
  const { mode, setMode } = useStore();
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="sm" className="gap-1 whitespace-nowrap text-muted-foreground @max-md/composer:px-2">
          {modeMeta[mode].short}
          <Icon icon={ArrowDown01Icon} className="size-3.5 opacity-70 @max-md/composer:hidden" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-72 p-1.5">
        {(Object.keys(modeMeta) as AutonomyMode[]).map((m) => (
          <DropdownMenuItem key={m} onSelect={() => setMode(m)} className="items-start gap-3 rounded-lg px-2.5 py-2">
            <div className="min-w-0 flex-1">
              <div className="text-[13px] font-medium">{modeMeta[m].label}</div>
              <div className="mt-0.5 text-xs leading-snug text-muted-foreground">{modeMeta[m].description}</div>
            </div>
            <Icon icon={Tick02Icon} strokeWidth={2} className={cn("mt-0.5 text-primary", m !== mode && "invisible")} />
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** Pick any model from any connected provider. The default provider is listed first. */
export function ModelPicker({ value, onChange }: { value?: string; onChange: (choice: string) => void }) {
  const { state, connecting } = useRunner();
  const navigate = useNavigate();
  const groups = useAllModels();
  const [query, setQuery] = useState("");
  const current = parseChoice(value, groups);
  const total = groups.reduce((n, g) => n + g.models.length, 0);
  const q = query.trim().toLowerCase();

  // Not connected yet: we don't know the models, so don't claim there are none.
  if (!state) {
    return (
      <Button variant="ghost" size="sm" disabled className="text-muted-foreground">
        {connecting ? "Connecting…" : "Not connected"}
      </Button>
    );
  }
  if (!current) {
    return (
      <Button variant="ghost" size="sm" className="text-primary" onClick={() => navigate("/settings/models")}>
        Add a model
      </Button>
    );
  }
  return (
    <DropdownMenu onOpenChange={(o) => !o && setQuery("")}>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="sm" className="max-w-[240px] min-w-0 shrink gap-1.5 text-muted-foreground @max-md/composer:max-w-[160px]">
          <BrandLogo id={modelMaker(current.provider, current.model)} name={current.label} className="size-4 flex-none rounded-[4px]" />
          <span className="truncate @max-sm/composer:hidden">{current.model}</span>
          <Icon icon={ArrowDown01Icon} className="size-3.5 flex-none opacity-70" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-80 p-1.5">
        {total > 10 && (
          <div className="relative mb-1" onKeyDown={(e) => e.stopPropagation()}>
            <Icon icon={Search01Icon} className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground" />
            <input
              autoFocus
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search models"
              className="h-8 w-full rounded-lg bg-secondary/70 pr-2 pl-8 text-[13px] outline-none placeholder:text-muted-foreground"
            />
          </div>
        )}
        <div className="max-h-[min(420px,55svh)] overflow-y-auto">
          {groups.map((g, gi) => {
            const list = g.models.filter((m) => !q || `${m.id} ${m.name} ${g.label}`.toLowerCase().includes(q));
            if (!list.length && !g.loading) return null;
            return (
              <DropdownMenuGroup key={g.provider} className={cn(gi > 0 && "mt-1.5")}>
                <DropdownMenuLabel className="flex items-center gap-2 px-2.5 py-1.5 text-[11px] font-medium text-muted-foreground">
                  <BrandLogo id={g.provider === "custom" ? undefined : g.provider} name={g.label} className="size-3.5 rounded-[3px]" />
                  {g.label}
                  {gi === 0 && <span className="text-[10px] font-normal opacity-80">Default</span>}
                  {g.loading && <Icon icon={Loading03Icon} className="ml-auto size-3 animate-spin" />}
                </DropdownMenuLabel>
                {list.map((m) => {
                  const on = current.provider === g.provider && current.model === m.id;
                  return (
                    <DropdownMenuItem key={m.id} onSelect={() => onChange(`${g.provider}/${m.id}`)} className="gap-2.5 rounded-lg px-2.5 py-1.5">
                      {modelMaker(g.provider, m.id) !== g.provider && <BrandLogo id={modelMaker(g.provider, m.id)} className="size-3.5 rounded-[3px]" />}
                      <span className="min-w-0 flex-1 truncate text-[13px]">{m.name}</span>
                      <Icon icon={Tick02Icon} strokeWidth={2} className={cn("text-primary", !on && "invisible")} />
                    </DropdownMenuItem>
                  );
                })}
              </DropdownMenuGroup>
            );
          })}
        </div>
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={() => navigate("/settings/models")} className="rounded-lg px-2.5 py-2 text-[13px]">
          Manage models
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

export function Composer({
  placeholder,
  onSubmit,
  autoFocus,
  className,
  minRows = 2,
  model,
  onModel,
  disabled,
  context,
  drawer,
  running,
  onStop,
}: {
  /** Reco is working: with an empty box, the send button becomes Stop. */
  running?: boolean;
  onStop?: () => void;
  /** Something shown in the strip behind the top of the box when there's no context (e.g. the active plan). */
  drawer?: React.ReactNode;
  /** A tag above the box saying what this message is for (e.g. changing the plan). Focuses the box. */
  context?: { label: string; onClear: () => void } | null;
  placeholder: string;
  onSubmit: (text: string, files: File[]) => void | Promise<void>;
  autoFocus?: boolean;
  className?: string;
  minRows?: number;
  model?: string;
  onModel?: (choice: string) => void;
  disabled?: boolean;
}) {
  const [value, setValue] = useState("");
  const { state } = useRunner();
  // Text that was already typed when dictation started; spoken words go after it.
  const base = useRef("");
  const joined = (spoken: string) => [base.current, spoken].filter(Boolean).join(" ");
  const resize = () => {
    const el = ref.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 240)}px`;
  };
  const dictation = useDictation((spoken) => {
    setValue(joined(spoken));
    requestAnimationFrame(resize);
  });
  const listening = dictation.state !== "idle";
  useEffect(() => {
    if (context) requestAnimationFrame(() => ref.current?.focus());
  }, [context]);
  const [files, setFiles] = useState<File[]>([]);
  const [drag, setDrag] = useState(false);
  const ref = useRef<HTMLTextAreaElement>(null);
  const picker = useRef<HTMLInputElement>(null);

  // Files dropped anywhere on the screen land here.
  useEffect(() => {
    const on = (e: Event) => {
      setFiles((f) => [...f, ...(e as CustomEvent<File[]>).detail]);
      requestAnimationFrame(() => ref.current?.focus());
    };
    window.addEventListener("reco:attach", on);
    return () => window.removeEventListener("reco:attach", on);
  }, []);

  useEffect(() => {
    if (!autoFocus) return;
    const on = (e: Event) => {
      setValue((e as CustomEvent<string>).detail);
      requestAnimationFrame(() => ref.current?.focus());
    };
    window.addEventListener("reco:prefill", on);
    return () => window.removeEventListener("reco:prefill", on);
  }, [autoFocus]);

  const submit = async (override?: string) => {
    const text = (override ?? value).trim();
    if (!text || disabled) return;
    const f = files;
    setValue("");
    setFiles([]);
    if (ref.current) ref.current.style.height = "auto";
    await onSubmit(text, f);
  };

  // Send while dictating: wait for the final words, then send everything.
  const sendDictation = async () => {
    const spoken = await dictation.stop();
    await submit(joined(spoken));
  };
  const startDictation = () => {
    base.current = value.trim();
    void dictation.start(dictationLocale(state?.settings.prefs?.language));
  };
  // Stop listening and leave the words in the box to edit.
  const stopDictation = async () => {
    const spoken = await dictation.stop();
    setValue(joined(spoken));
    requestAnimationFrame(() => {
      resize();
      ref.current?.focus();
    });
  };

  // ⌘D toggles dictation; ⌘N asks the new message box for focus.
  const keys = useRef({ toggle: () => {} });
  keys.current.toggle = () => {
    if (!isTauri || disabled) return;
    if (dictation.state === "listening") void stopDictation();
    else if (dictation.state === "idle") startDictation();
  };
  useEffect(() => {
    const dictate = () => keys.current.toggle();
    const focus = () => ref.current?.focus();
    window.addEventListener("reco:dictate", dictate);
    window.addEventListener("reco:focus-composer", focus);
    return () => {
      window.removeEventListener("reco:dictate", dictate);
      window.removeEventListener("reco:focus-composer", focus);
    };
  }, []);

  return (
    <div className={cn("relative", className)}>
      {/* What this message is for, as a strip tucked behind the top of the box (like replying in Claude). */}
      {!context && drawer && (
        <div className="mx-3 -mb-4 rounded-t-[16px] bg-secondary pb-4 shadow-[0_-4px_14px_-6px_rgb(0_0_0/0.12)] animate-in fade-in slide-in-from-bottom-2 duration-200">
          {drawer}
        </div>
      )}
      {context && (
        <div className="mx-3 -mb-4 flex items-center gap-2 rounded-t-[16px] bg-secondary px-4 pt-2 pb-6 text-[12.5px] shadow-[0_-4px_14px_-6px_rgb(0_0_0/0.12)] animate-in fade-in slide-in-from-bottom-2 duration-200">
          <span className="min-w-0 flex-1 truncate text-muted-foreground">{context.label}</span>
          <button
            type="button"
            aria-label="Cancel"
            onClick={context.onClear}
            className="-mr-1.5 inline-flex size-6 flex-none items-center justify-center rounded-md text-muted-foreground hover:bg-background/70 hover:text-foreground"
          >
            <Icon icon={Cancel01Icon} className="size-3.5" />
          </button>
        </div>
      )}
    <div
      className={cn(
        "@container/composer relative rounded-card bg-card ring-1 ring-border transition-[box-shadow] duration-150",
        "focus-within:ring-[color-mix(in_oklch,var(--border),var(--foreground)_18%)]",
        drag && "ring-2 ring-primary",
      )}
      onClick={() => ref.current?.focus()}
      onDragOver={(e) => {
        e.preventDefault();
        setDrag(true);
      }}
      onDragLeave={() => setDrag(false)}
      onDrop={(e) => {
        e.preventDefault();
        setDrag(false);
        setFiles((f) => [...f, ...Array.from(e.dataTransfer.files)]);
      }}
    >
      {files.length > 0 && (
        <div className="flex flex-wrap gap-1.5 px-3 pt-3">
          {files.map((f, i) => (
            <span key={`${f.name}-${i}`} className="inline-flex items-center gap-1.5 rounded-lg bg-secondary py-1 pr-1 pl-2.5 text-[12px]">
              <Icon icon={f.name.toLowerCase().endsWith(".pdf") ? fileIcon.pdf : f.type.startsWith("image/") ? fileIcon.image : fileIcon.doc} className="size-3.5 text-muted-foreground" />
              <span className="max-w-[180px] truncate">{f.name}</span>
              <button type="button" aria-label={`Remove ${f.name}`} onClick={() => setFiles((all) => all.filter((_, j) => j !== i))} className="inline-flex size-5 items-center justify-center rounded-md text-muted-foreground hover:bg-background">
                <Icon icon={Cancel01Icon} className="size-3" />
              </button>
            </span>
          ))}
        </div>
      )}
      <textarea
        ref={ref}
        autoFocus={autoFocus}
        rows={minRows}
        value={value}
        onChange={(e) => {
          setValue(e.target.value);
          e.target.style.height = "auto";
          e.target.style.height = `${Math.min(e.target.scrollHeight, 240)}px`;
        }}
        onKeyDown={(e) => {
          if (listening) {
            if (e.key === "Escape") {
              e.preventDefault();
              dictation.cancel();
              setValue(base.current);
            } else if (e.key === "Enter") {
              e.preventDefault();
              void sendDictation();
            }
            return;
          }
          if (e.key === "Enter" && !e.shiftKey) {
            e.preventDefault();
            void submit();
          }
        }}
        readOnly={listening}
        placeholder={placeholder}
        className="block w-full resize-none bg-transparent px-4 pt-3.5 pb-1 text-[15px] leading-relaxed outline-none placeholder:text-muted-foreground/80"
      />
      {listening ? (
        <div className="flex items-center gap-2 px-2.5 pb-2.5">
          <Waveform level={dictation.level} active={dictation.state === "listening"} />
          <span className="text-[13px] text-muted-foreground">{dictation.state === "listening" ? "Listening" : "Finishing"}</span>
          <div className="ml-auto flex items-center gap-1">
            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  variant="secondary"
                  size="icon-sm"
                  className="rounded-lg"
                  aria-label="Stop dictation"
                  onClick={(e) => {
                    e.stopPropagation();
                    void stopDictation();
                  }}
                >
                  <Icon icon={StopIcon} strokeWidth={2} />
                </Button>
              </TooltipTrigger>
              <TooltipContent>Stop and edit · ⌘D</TooltipContent>
            </Tooltip>
            <Tooltip>
              <TooltipTrigger asChild>
                <Button size="icon-sm" className="rounded-lg" aria-label="Send" disabled={disabled} onClick={(e) => (e.stopPropagation(), void sendDictation())}>
                  <Icon icon={ArrowUp02Icon} strokeWidth={2} />
                </Button>
              </TooltipTrigger>
              <TooltipContent>Send · Enter</TooltipContent>
            </Tooltip>
          </div>
        </div>
      ) : (
      <div className="flex min-w-0 items-center gap-1 px-2.5 pb-2.5">
        <input ref={picker} type="file" multiple hidden accept=".pdf,image/*,.heic,.heif,.doc,.docx,.rtf,.odt,.txt,.md,.csv,.html,.eml" onChange={(e) => e.target.files && setFiles((f) => [...f, ...Array.from(e.target.files!)])} />
        <Tooltip>
          <TooltipTrigger asChild>
            <Button variant="ghost" size="icon-sm" className="text-muted-foreground" aria-label="Attach files" onClick={() => picker.current?.click()}>
              <Icon icon={Attachment01Icon} />
            </Button>
          </TooltipTrigger>
          <TooltipContent>Attach invoice, photos or PDFs</TooltipContent>
        </Tooltip>
        {/* On Reco Cloud, Reco picks the model: no picker, no model names. */}
        {onModel && state?.settings.modelsMode !== "cloud" && <ModelPicker value={model} onChange={onModel} />}
        <div className="ml-auto flex flex-none items-center gap-1">
          <ModePicker />
          {isTauri && (
            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  variant="ghost"
                  size="icon-sm"
                  className="text-muted-foreground"
                  aria-label="Dictate"
                  disabled={disabled}
                  onClick={(e) => {
                    e.stopPropagation();
                    startDictation();
                  }}
                >
                  <Icon icon={Mic01Icon} />
                </Button>
              </TooltipTrigger>
              <TooltipContent>Dictate · ⌘D</TooltipContent>
            </Tooltip>
          )}
          {running && onStop && !value.trim() ? (
            <Tooltip>
              <TooltipTrigger asChild>
                <Button size="icon-sm" className="rounded-lg" disabled={disabled} onClick={onStop} aria-label="Stop">
                  <Icon icon={StopIcon} strokeWidth={2} className="fill-current" />
                </Button>
              </TooltipTrigger>
              <TooltipContent>Stop Reco</TooltipContent>
            </Tooltip>
          ) : (
            <Button size="icon-sm" className="rounded-lg" disabled={!value.trim() || disabled} onClick={() => void submit()} aria-label="Send">
              <Icon icon={ArrowUp02Icon} strokeWidth={2} />
            </Button>
          )}
        </div>
      </div>
      )}
    </div>
    </div>
  );
}

/** Five bars that follow the mic level, like the system dictation indicator. */
function Waveform({ level, active }: { level: number; active: boolean }) {
  const shape = [0.45, 0.8, 1, 0.75, 0.5];
  return (
    <span aria-hidden className="ml-1.5 flex h-5 items-center gap-[3px]">
      {shape.map((k, i) => (
        <span
          key={i}
          className={cn("w-[3px] rounded-full bg-primary transition-[height] duration-100 ease-out", !active && "opacity-40")}
          style={{ height: `${Math.max(4, Math.round(4 + level * k * 16))}px` }}
        />
      ))}
    </span>
  );
}
