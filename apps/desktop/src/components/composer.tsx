import { ArrowDown01Icon, ArrowUp02Icon, Attachment01Icon, Cancel01Icon, Tick02Icon } from "@hugeicons/core-free-icons";
import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router";
import { fileIcon } from "@/components/file-preview";
import { Icon } from "@/components/icon";
import { BrandLogo } from "@/components/reco";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { useRunner } from "@/lib/runner";
import { modeMeta, useStore, type AutonomyMode } from "@/lib/store";
import { cn } from "@/lib/utils";

export function ModePicker() {
  const { mode, setMode } = useStore();
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="sm" className="gap-1 text-muted-foreground">
          {modeMeta[mode].short}
          <Icon icon={ArrowDown01Icon} className="size-3.5 opacity-70" />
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

/** Pick which connected model works this case. Lists only models the user actually added. */
export function ModelPicker({ value, onChange }: { value?: string; onChange: (provider: string) => void }) {
  const { state, connecting } = useRunner();
  const navigate = useNavigate();
  const models = state?.runner.models ?? [];
  const current = models.find((m) => m.provider === value) ?? models[0];

  // Not connected yet: we don't know the models, so don't claim there are none.
  if (!state) {
    return (
      <Button variant="ghost" size="sm" disabled className="text-muted-foreground">
        {connecting ? "Connecting…" : "Not connected"}
      </Button>
    );
  }
  if (!models.length) {
    return (
      <Button variant="ghost" size="sm" className="text-primary" onClick={() => navigate("/settings/models")}>
        Add a model
      </Button>
    );
  }
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="sm" className="max-w-[220px] gap-1.5 text-muted-foreground">
          <BrandLogo id={current.provider === "custom" ? undefined : current.provider} name={current.label} className="size-4 rounded-[4px]" />
          <span className="truncate">{current.model}</span>
          <Icon icon={ArrowDown01Icon} className="size-3.5 flex-none opacity-70" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-72 p-1.5">
        {models.map((m) => (
          <DropdownMenuItem key={m.provider} onSelect={() => onChange(m.provider)} className="gap-2.5 rounded-lg px-2.5 py-2">
            <BrandLogo id={m.provider === "custom" ? undefined : m.provider} name={m.label} className="size-5 rounded-[5px]" />
            <div className="min-w-0 flex-1 leading-tight">
              <div className="truncate text-[13px] font-medium">{m.label}</div>
              <div className="truncate text-[11px] text-muted-foreground">{m.model}</div>
            </div>
            <Icon icon={Tick02Icon} strokeWidth={2} className={cn("text-primary", m.provider !== current.provider && "invisible")} />
          </DropdownMenuItem>
        ))}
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
}: {
  placeholder: string;
  onSubmit: (text: string, files: File[]) => void | Promise<void>;
  autoFocus?: boolean;
  className?: string;
  minRows?: number;
  model?: string;
  onModel?: (provider: string) => void;
  disabled?: boolean;
}) {
  const [value, setValue] = useState("");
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

  const submit = async () => {
    const text = value.trim();
    if (!text || disabled) return;
    const f = files;
    setValue("");
    setFiles([]);
    if (ref.current) ref.current.style.height = "auto";
    await onSubmit(text, f);
  };

  return (
    <div
      className={cn(
        "rounded-[20px] bg-card ring-1 ring-border transition-[box-shadow] duration-150",
        "focus-within:ring-[color-mix(in_oklch,var(--border),var(--foreground)_18%)]",
        drag && "ring-2 ring-primary",
        className,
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
          if (e.key === "Enter" && !e.shiftKey) {
            e.preventDefault();
            void submit();
          }
        }}
        placeholder={placeholder}
        className="block w-full resize-none bg-transparent px-4 pt-3.5 pb-1 text-[15px] leading-relaxed outline-none placeholder:text-muted-foreground/80"
      />
      <div className="flex items-center gap-1 px-2.5 pb-2.5">
        {onModel && <ModelPicker value={model} onChange={onModel} />}
        <input ref={picker} type="file" multiple hidden accept=".pdf,image/*,.txt,.eml" onChange={(e) => e.target.files && setFiles((f) => [...f, ...Array.from(e.target.files!)])} />
        <Tooltip>
          <TooltipTrigger asChild>
            <Button variant="ghost" size="icon-sm" className="text-muted-foreground" aria-label="Attach files" onClick={() => picker.current?.click()}>
              <Icon icon={Attachment01Icon} />
            </Button>
          </TooltipTrigger>
          <TooltipContent>Attach invoice, photos or PDFs</TooltipContent>
        </Tooltip>
        <div className="ml-auto flex items-center gap-1">
          <ModePicker />
          <Button size="icon-sm" className="rounded-lg" disabled={!value.trim() || disabled} onClick={() => void submit()} aria-label="Send">
            <Icon icon={ArrowUp02Icon} strokeWidth={2} />
          </Button>
        </div>
      </div>
    </div>
  );
}
