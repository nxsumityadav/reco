import { useId, useLayoutEffect, useRef, useState } from "react";
import { ArrowUpRight01Icon, Tick02Icon } from "@hugeicons/core-free-icons";
import { Icon } from "@/components/icon";
import { CATEGORIES, useCasesIn, type UseCase } from "@/data/use-cases";

/** One use case: what it is, and how a typical case ends. */
export function UseCaseCard({ u }: { u: UseCase }) {
  return (
    <a
      href={`/use-cases/${u.slug}`}
      className="group relative flex flex-col rounded-[28px] bg-white p-2 shadow-[0_0_0_1px_rgb(31_29_26/0.05),0_1px_2px_rgb(31_29_26/0.04)] transition duration-300 hover:-translate-y-0.5 hover:shadow-[0_0_0_1px_rgb(31_29_26/0.06),0_24px_48px_-28px_rgb(60_50_120/0.35)]"
    >
      <div className="flex flex-1 flex-col px-5 pt-5 pb-4">
        <div className="flex items-start justify-between">
          <span className="inline-flex size-11 items-center justify-center rounded-[14px] bg-gradient-to-br from-[#fff1e4] via-[#efeaff] to-[#e2f4fa] text-ink shadow-[inset_0_0_0_1px_rgb(31_29_26/0.04)]">
            <Icon icon={u.icon} className="size-[22px]" />
          </span>
          <span className="inline-flex size-8 items-center justify-center rounded-full text-muted transition group-hover:bg-sand group-hover:text-ink">
            <Icon icon={ArrowUpRight01Icon} className="size-4" />
          </span>
        </div>
        <h3 className="mt-5 text-[17px] font-semibold tracking-[-0.01em]">{u.name}</h3>
        <p className="mt-1.5 text-[14.5px] leading-relaxed text-muted">{u.blurb}</p>
      </div>
      <div className="flex items-center gap-2.5 rounded-[20px] bg-ok-soft/70 px-4 py-3 text-[14px] font-medium text-ok">
        <span className="inline-flex size-5 flex-none items-center justify-center rounded-full bg-ok text-white">
          <Icon icon={Tick02Icon} className="size-3" strokeWidth={2.6} />
        </span>
        <span className="truncate">{u.card.result}</span>
      </div>
    </a>
  );
}

/**
 * Use cases by category behind a sliding segmented control. Every panel is in
 * the HTML (hidden until chosen), so all links are crawlable.
 */
export function UseCaseTabs() {
  const [active, setActive] = useState(0);
  const id = useId();
  const track = useRef<HTMLDivElement>(null);
  const [thumb, setThumb] = useState<{ left: number; width: number } | null>(null);

  useLayoutEffect(() => {
    const measure = () => {
      const el = track.current?.querySelectorAll<HTMLButtonElement>("[role=tab]")[active];
      if (el) setThumb({ left: el.offsetLeft, width: el.offsetWidth });
    };
    measure();
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, [active]);

  return (
    <div>
      <div className="-mx-5 overflow-x-auto px-5 [scrollbar-width:none] sm:mx-0 sm:px-0">
        <div ref={track} role="tablist" aria-label="Use case categories" className="relative mx-auto flex w-max gap-1 rounded-full bg-white/70 p-1.5 shadow-[0_0_0_1px_rgb(31_29_26/0.05)] backdrop-blur">
          {thumb && (
            <span
              aria-hidden
              className="absolute top-1.5 bottom-1.5 rounded-full bg-ink shadow-[0_1px_2px_rgb(0_0_0/0.2)] transition-all duration-500 ease-[cubic-bezier(.22,1,.36,1)]"
              style={{ left: thumb.left, width: thumb.width }}
            />
          )}
          {CATEGORIES.map((c, i) => (
            <button
              key={c.id}
              role="tab"
              id={`${id}-tab-${i}`}
              aria-selected={active === i}
              aria-controls={`${id}-panel-${i}`}
              onClick={() => setActive(i)}
              className={`relative z-10 h-10 rounded-full px-4 text-[14.5px] font-medium whitespace-nowrap transition-colors duration-300 sm:px-5 ${
                active === i ? "text-white" : "text-ink-soft hover:text-ink"
              } ${!thumb && active === i ? "bg-ink" : ""}`}
            >
              {c.name}
            </button>
          ))}
        </div>
      </div>
      {CATEGORIES.map((c, i) => (
        <div
          key={c.id}
          role="tabpanel"
          id={`${id}-panel-${i}`}
          aria-labelledby={`${id}-tab-${i}`}
          hidden={active !== i}
          className="mt-10 grid animate-[fade-up_.5s_cubic-bezier(.22,1,.36,1)] gap-4 sm:grid-cols-2 lg:grid-cols-3"
        >
          {useCasesIn(c.id).map((u) => (
            <UseCaseCard key={u.slug} u={u} />
          ))}
        </div>
      ))}
    </div>
  );
}
