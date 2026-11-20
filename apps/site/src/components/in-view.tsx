import { useEffect, useRef, useState, type ElementType, type ReactNode } from "react";

/**
 * True once the element has scrolled into view. Server-rendered markup starts
 * in its finished state; animations only run once the browser says it's seen.
 */
export function useInView<T extends Element>(threshold = 0.35) {
  const ref = useRef<T>(null);
  const [seen, setSeen] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el || seen) return;
    const io = new IntersectionObserver(
      ([e]) => {
        if (e?.isIntersecting) {
          setSeen(true);
          io.disconnect();
        }
      },
      { threshold },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [seen, threshold]);
  return [ref, seen] as const;
}

/** Marks its element data-play when it enters the viewport. */
export function Play({ as: Tag = "div", className, children, threshold }: { as?: ElementType; className?: string; children: ReactNode; threshold?: number }) {
  const [ref, seen] = useInView<HTMLDivElement>(threshold);
  return (
    <Tag ref={ref} className={className} data-play={seen || undefined}>
      {children}
    </Tag>
  );
}
