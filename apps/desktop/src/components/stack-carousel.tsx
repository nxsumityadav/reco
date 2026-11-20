import { ArrowLeft01Icon, ArrowRight01Icon } from "@hugeicons/core-free-icons";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Icon } from "@/components/icon";
import { cn } from "@/lib/utils";

/**
 * A stack of cards, one in front and the rest peeking out underneath, like a deck. Used when Reco
 * asks several questions or needs several approvals at once. Arrows (or ←/→) move through it, and it
 * moves on by itself when the front card is done.
 */
export function StackCarousel<T extends { id: string }>({
  items,
  isOpen,
  render,
  className,
}: {
  items: T[];
  /** Still needs the user. The stack starts at, and moves on to, the first open item. */
  isOpen: (item: T) => boolean;
  render: (item: T) => ReactNode;
  className?: string;
}) {
  const firstOpen = () => {
    const i = items.findIndex(isOpen);
    return i < 0 ? items.length - 1 : i;
  };
  const [idx, setIdx] = useState(firstOpen);
  const [dir, setDir] = useState<1 | -1>(1);
  const openKey = items.map((x) => (isOpen(x) ? 1 : 0)).join("");
  const first = useRef(true);

  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    const next = firstOpen();
    setDir(next >= idx ? 1 : -1);
    setIdx(next);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [openKey, items.length]);

  const go = (i: number) => {
    if (i < 0 || i >= items.length || i === idx) return;
    setDir(i > idx ? 1 : -1);
    setIdx(i);
  };
  const cur = Math.min(idx, items.length - 1);
  const behind = Math.min(2, items.length - 1 - cur);

  return (
    <div
      className={cn("outline-none", className)}
      tabIndex={-1}
      onKeyDown={(e) => {
        const t = e.target as HTMLElement;
        if (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.isContentEditable) return;
        if (e.key === "ArrowRight") go(cur + 1);
        if (e.key === "ArrowLeft") go(cur - 1);
      }}
    >
      <div className="mb-2 flex items-center justify-end gap-1 pr-0.5">
        <button
          type="button"
          aria-label="Previous"
          disabled={cur === 0}
          onClick={() => go(cur - 1)}
          className="inline-flex size-7 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-accent hover:text-foreground disabled:pointer-events-none disabled:opacity-35"
        >
          <Icon icon={ArrowLeft01Icon} className="size-4" />
        </button>
        <button
          type="button"
          aria-label="Next"
          disabled={cur === items.length - 1}
          onClick={() => go(cur + 1)}
          className="inline-flex size-7 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-accent hover:text-foreground disabled:pointer-events-none disabled:opacity-35"
        >
          <Icon icon={ArrowRight01Icon} className="size-4" />
        </button>
      </div>
      <div className="relative" style={{ paddingBottom: behind * 8 }}>
        {/* The cards underneath: their bottom edges peek out, smaller and fainter. */}
        {Array.from({ length: behind }, (_, i) => (
          <div
            key={i}
            aria-hidden
            className="absolute inset-x-0 top-0 rounded-[22px] bg-secondary transition-all duration-300"
            style={{
              bottom: (behind - i - 1) * 8,
              transform: `scaleX(${1 - (i + 1) * 0.04})`,
              opacity: 0.55 - i * 0.2,
              zIndex: behind - i,
            }}
          />
        ))}
        <div
          key={items[cur].id}
          className={cn(
            "relative z-10 rounded-[22px] bg-secondary/70 p-4 backdrop-blur-sm animate-in fade-in duration-300 sm:p-5",
            dir > 0 ? "slide-in-from-right-6" : "slide-in-from-left-6",
          )}
        >
          {render(items[cur])}
        </div>
      </div>
    </div>
  );
}
