import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { cn } from "@/lib/utils";

export interface SegmentOption<T extends string> {
  value: T;
  label: ReactNode;
  disabled?: boolean;
}

/**
 * Segmented control with a glass thumb that slides and resizes to the selected option,
 * the way macOS and iOS segmented controls move.
 */
export function Segmented<T extends string>({
  value,
  onChange,
  options,
  size = "md",
  className,
  ariaLabel,
}: {
  value: T;
  onChange: (v: T) => void;
  options: SegmentOption<T>[];
  size?: "sm" | "md";
  className?: string;
  ariaLabel?: string;
}) {
  const wrap = useRef<HTMLDivElement>(null);
  const [thumb, setThumb] = useState<{ x: number; w: number } | null>(null);

  useLayoutEffect(() => {
    const el = wrap.current?.querySelector<HTMLElement>(`[data-value="${CSS.escape(value)}"]`);
    if (!el) return;
    const update = () => setThumb({ x: el.offsetLeft, w: el.offsetWidth });
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, [value, options.length]);

  return (
    <div
      ref={wrap}
      role="radiogroup"
      aria-label={ariaLabel}
      className={cn("relative inline-flex w-fit rounded-[12px] bg-secondary/80 p-1", size === "sm" && "rounded-[10px] p-0.5", className)}
    >
      {thumb && (
        <span
          aria-hidden
          className={cn(
            "glass-thumb absolute top-1 bottom-1 rounded-[8px] transition-[transform,width] duration-300",
            size === "sm" && "top-0.5 bottom-0.5 rounded-[8px]",
          )}
          style={{ width: thumb.w, transform: `translateX(${thumb.x - (size === "sm" ? 2 : 4)}px)`, left: size === "sm" ? 2 : 4 }}
        />
      )}
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={value === o.value}
          data-value={o.value}
          disabled={o.disabled}
          onClick={() => onChange(o.value)}
          className={cn(
            "relative z-10 inline-flex items-center justify-center gap-1.5 whitespace-nowrap transition-colors duration-200 active:scale-[0.97] disabled:opacity-50",
            size === "sm" ? "h-7 rounded-[8px] px-3 text-[12px]" : "h-8 rounded-[8px] px-3.5 text-[13px]",
            value === o.value ? "font-medium text-foreground" : "text-muted-foreground hover:text-foreground",
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}
