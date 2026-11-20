import { ArrowDown01Icon, Tick02Icon } from "@hugeicons/core-free-icons";
import { useEffect, useMemo, useRef, useState } from "react";
import { Icon } from "@/components/icon";
import { cn } from "@/lib/utils";

export interface ComboOption {
  value: string;
  hint?: string;
}

/**
 * A searchable picker that stays a plain text field: type to filter, arrows and Enter to pick.
 * With `allowCustom`, whatever was typed is kept if nothing in the list matches.
 */
export function Combobox({
  id,
  value,
  onChange,
  options,
  placeholder,
  allowCustom,
  disabled,
  className,
}: {
  id?: string;
  value: string;
  onChange: (value: string, option?: ComboOption) => void;
  options: ComboOption[];
  placeholder?: string;
  allowCustom?: boolean;
  disabled?: boolean;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState<string | null>(null);
  const [active, setActive] = useState(0);
  const list = useRef<HTMLDivElement>(null);
  const text = query ?? value;

  const shown = useMemo(() => {
    const q = (query ?? "").trim().toLowerCase();
    if (!q) return options.slice(0, 80);
    const starts: ComboOption[] = [];
    const has: ComboOption[] = [];
    for (const o of options) {
      const v = o.value.toLowerCase();
      if (v.startsWith(q)) starts.push(o);
      else if (v.includes(q) || o.hint?.toLowerCase().startsWith(q)) has.push(o);
      if (starts.length > 80) break;
    }
    return [...starts, ...has].slice(0, 80);
  }, [options, query]);

  useEffect(() => setActive(0), [query]);
  useEffect(() => {
    list.current?.querySelector<HTMLElement>(`[data-i="${active}"]`)?.scrollIntoView({ block: "nearest" });
  }, [active]);

  const pick = (o: ComboOption) => {
    onChange(o.value, o);
    setQuery(null);
    setOpen(false);
  };
  const close = () => {
    if (query !== null) {
      const exact = options.find((o) => o.value.toLowerCase() === query.trim().toLowerCase());
      if (exact) onChange(exact.value, exact);
      else if (allowCustom) onChange(query.trim());
    }
    setQuery(null);
    setOpen(false);
  };

  return (
    <div className={cn("relative", className)}>
      <input
        id={id}
        role="combobox"
        aria-expanded={open}
        aria-autocomplete="list"
        autoComplete="off"
        spellCheck={false}
        disabled={disabled}
        value={text}
        placeholder={placeholder}
        onFocus={(e) => {
          setOpen(true);
          e.target.select();
        }}
        onChange={(e) => {
          setQuery(e.target.value);
          setOpen(true);
        }}
        onBlur={close}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown") {
            e.preventDefault();
            setOpen(true);
            setActive((a) => Math.min(a + 1, shown.length - 1));
          } else if (e.key === "ArrowUp") {
            e.preventDefault();
            setActive((a) => Math.max(a - 1, 0));
          } else if (e.key === "Enter" && open) {
            e.preventDefault();
            if (shown[active]) pick(shown[active]);
            else close();
          } else if (e.key === "Escape") {
            setQuery(null);
            setOpen(false);
          }
        }}
        className="h-10 w-full min-w-0 rounded-[10px] bg-transparent pr-8 pl-3 text-[14px] ring-1 ring-input transition-[box-shadow] outline-none placeholder:text-muted-foreground focus:ring-2 focus:ring-ring/50 disabled:opacity-50"
      />
      <Icon icon={ArrowDown01Icon} className="pointer-events-none absolute top-1/2 right-2.5 size-3.5 -translate-y-1/2 text-muted-foreground" />
      {open && shown.length > 0 && (
        <div
          ref={list}
          role="listbox"
          onMouseDown={(e) => e.preventDefault()}
          className="glass arrive absolute inset-x-0 top-full z-30 mt-1.5 max-h-64 overflow-y-auto rounded-[14px] p-1"
        >
          {shown.map((o, i) => (
            <button
              key={`${o.value}|${o.hint ?? ""}`}
              type="button"
              role="option"
              data-i={i}
              aria-selected={o.value === value}
              onMouseEnter={() => setActive(i)}
              onClick={() => pick(o)}
              className={cn("flex w-full items-center gap-2 rounded-[10px] px-2.5 py-1.5 text-left text-[13px]", i === active && "bg-accent")}
            >
              <span className="min-w-0 flex-1 truncate">{o.value}</span>
              {o.hint && <span className="truncate text-[12px] text-muted-foreground">{o.hint}</span>}
              {o.value === value && <Icon icon={Tick02Icon} strokeWidth={2} className="size-3.5 text-primary" />}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
