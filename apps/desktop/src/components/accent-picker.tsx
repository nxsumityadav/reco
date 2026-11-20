import { Tick02Icon } from "@hugeicons/core-free-icons";
import { useEffect, useState } from "react";
import { HexColorInput, HexColorPicker } from "react-colorful";
import { Icon } from "@/components/icon";
import { DropdownMenu, DropdownMenuContent, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";

/**
 * The custom accent swatch: a rainbow ring until chosen, then the colour itself. Opens Reco's own
 * picker (drag in the field and along the hue bar, or type a hex), not the system panel.
 */
export function AccentPicker({ active, color, onChange }: { active: boolean; color: string; onChange: (hex: string) => void }) {
  const [draft, setDraft] = useState(color);
  useEffect(() => setDraft(color), [color]);

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          aria-label="Custom colour"
          title="Custom"
          className={cn(
            "inline-flex size-7 items-center justify-center rounded-full transition-transform hover:scale-110",
            active && "ring-2 ring-foreground/70 ring-offset-2 ring-offset-background",
          )}
          style={{ background: active ? color : "conic-gradient(from 0deg, #ff5f57, #febc2e, #28c840, #34c3ff, #5b55f0, #ff4fd8, #ff5f57)" }}
        >
          {active && <Icon icon={Tick02Icon} className="size-3.5 text-white" strokeWidth={2.4} />}
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="reco-picker w-60 rounded-card p-3" onCloseAutoFocus={(e) => e.preventDefault()}>
        <HexColorPicker
          color={draft}
          onChange={(c) => {
            setDraft(c);
            onChange(c);
          }}
        />
        <div className="mt-3 flex items-center gap-2">
          <span className="size-8 flex-none rounded-inner shadow-[inset_0_0_0_1px_rgb(0_0_0/0.1)]" style={{ background: draft }} />
          <div className="flex h-8 min-w-0 flex-1 items-center gap-1 rounded-inner bg-secondary px-2.5 font-mono text-[13px]">
            <span className="text-muted-foreground">#</span>
            <HexColorInput
              color={draft}
              onChange={(c) => {
                setDraft(c);
                onChange(c);
              }}
              className="w-full bg-transparent uppercase outline-none"
              aria-label="Hex colour"
            />
          </div>
        </div>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
