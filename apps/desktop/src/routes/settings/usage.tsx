import { ArrowDown01Icon, Tick02Icon } from "@hugeicons/core-free-icons";
import { useEffect, useMemo, useState } from "react";
import { Icon } from "@/components/icon";
import type { DateRange } from "react-day-picker";
import { Calendar } from "@/components/ui/calendar";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { useRunner, type UsageDay, type UsageTotals } from "@/lib/runner";
import { cn } from "@/lib/utils";
import { Section, SettingsHeader } from "./layout";

const RANGES = [7, 30, 90] as const;

/** Friendly names for tools; anything else is shown from its id. */
const TOOL_NAMES: Record<string, string> = {
  web_search: "Web search",
  case_law_search: "Case law search",
  legal_verify: "Judgment checks",
  research: "Parallel research",
  browser_open: "Opened pages",
  browser_fill: "Filled fields",
  browser_click: "Clicks",
  browser_submit: "Form submits",
  browser_upload: "File uploads",
  memory_view: "Read memory",
  memory_write: "Saved memory",
  memory_delete: "Deleted memory",
  case_files: "Read case files",
  create_artifact: "Drafts",
  brand_lookup: "Brand lookups",
  brand_update: "Brand contacts saved",
  case_update: "Case updates",
  plan_step: "Plan steps",
  load_skill: "Playbooks",
  GMAIL_FETCH_EMAILS: "Gmail searches",
  GMAIL_FETCH_MESSAGE_BY_THREAD_ID: "Email threads read",
  GMAIL_SEND_EMAIL: "Emails sent",
  GMAIL_REPLY_TO_THREAD: "Email replies",
  GMAIL_CREATE_EMAIL_DRAFT: "Email drafts",
};
const toolName = (id: string) => TOOL_NAMES[id] ?? id.replace(/_/g, " ").toLowerCase().replace(/^\w/, (c) => c.toUpperCase());

const num = (n: number) => (n >= 1_000_000 ? `${(n / 1_000_000).toFixed(1)}M` : n >= 10_000 ? `${Math.round(n / 1000)}k` : n.toLocaleString("en-IN"));
const inr = (n: number) => (n === 0 ? "₹0" : n < 0.01 ? "<₹0.01" : `₹${n.toFixed(2)}`);
const dayLabel = (d: string) => new Date(`${d}T00:00:00`).toLocaleDateString("en-IN", { day: "numeric", month: "short" });

function sum(days: UsageDay[]) {
  const t = { input: 0, cached: 0, output: 0, inr: 0, calls: 0, tools: 0, user: 0, reco: 0 };
  const models: Record<string, UsageTotals> = {};
  const tools: Record<string, number> = {};
  for (const d of days) {
    t.input += d.input;
    t.cached += d.cached;
    t.output += d.output;
    t.inr += d.inr;
    t.calls += d.calls;
    t.user += d.chars?.user ?? 0;
    t.reco += d.chars?.reco ?? 0;
    for (const [m, u] of Object.entries(d.models ?? {})) {
      const a = (models[m] ??= { input: 0, cached: 0, output: 0, inr: 0, calls: 0 });
      a.input += u.input;
      a.cached += u.cached;
      a.output += u.output;
      a.inr += u.inr;
      a.calls += u.calls;
    }
    for (const [k, n] of Object.entries(d.tools ?? {})) {
      tools[k] = (tools[k] ?? 0) + n;
      t.tools += n;
    }
  }
  return { t, models, tools };
}

export function UsageSettings() {
  const { api } = useRunner();
  const [range, setRange] = useState<number | { from: string; to: string }>(30);
  const [menu, setMenu] = useState(false);
  const [picking, setPicking] = useState(false);
  const [draft, setDraft] = useState<DateRange | undefined>();
  const [days, setDays] = useState<UsageDay[] | null>(null);

  useEffect(() => {
    if (!api) return;
    let live = true;
    void api
      .usage(range)
      .then((r) => live && setDays(r.days))
      .catch(() => live && setDays([]));
    return () => {
      live = false;
    };
  }, [api, typeof range === "number" ? range : `${range.from}:${range.to}`]); // eslint-disable-line react-hooks/exhaustive-deps

  const rangeLabel = typeof range === "number" ? `Last ${range} days` : `${dayLabel(range.from)} – ${dayLabel(range.to)}`;
  const long = (days?.length ?? 0) > 30;

  const { t, models, tools } = useMemo(() => sum(days ?? []), [days]);
  const chart = (days ?? []).map((d) => ({ day: dayLabel(d.day), input: d.input, output: d.output, inr: d.inr }));
  const modelRows = Object.entries(models).sort((a, b) => b[1].input + b[1].output - (a[1].input + a[1].output));
  const toolRows = Object.entries(tools).sort((a, b) => b[1] - a[1]);
  const topTool = toolRows[0]?.[1] ?? 1;

  return (
    <>
      <SettingsHeader
        title="Usage"
        action={
          <DropdownMenu
            open={menu}
            onOpenChange={(o) => {
              setMenu(o);
              if (!o) setPicking(false);
            }}
          >
            <DropdownMenuTrigger asChild>
              <button type="button" className="flex items-center gap-1.5 rounded-full bg-secondary px-3.5 py-1.5 text-[13px] font-medium transition-colors hover:bg-accent">
                {rangeLabel}
                <Icon icon={ArrowDown01Icon} className="size-3.5 text-muted-foreground" />
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className={cn(picking ? "w-auto p-2" : "min-w-40")}>
              {picking ? (
                <Calendar
                  mode="range"
                  autoFocus
                  selected={draft}
                  defaultMonth={draft?.from ?? new Date()}
                  disabled={{ after: new Date() }}
                  endMonth={new Date()}
                  onSelect={(r) => {
                    setDraft(r);
                    // Second click sets the end day: show that span.
                    if (r?.from && r.to && r.from.getTime() !== r.to.getTime()) {
                      setRange({ from: isoDay(r.from), to: isoDay(r.to) });
                      setMenu(false);
                      setPicking(false);
                    }
                  }}
                />
              ) : (
                <>
                  {RANGES.map((r) => (
                    <DropdownMenuItem key={r} onSelect={() => setRange(r)} className="justify-between">
                      Last {r} days
                      {r === range && <Icon icon={Tick02Icon} className="size-3.5" />}
                    </DropdownMenuItem>
                  ))}
                  <DropdownMenuItem
                    onSelect={(e) => {
                      e.preventDefault();
                      setDraft(typeof range === "number" ? undefined : { from: new Date(`${range.from}T00:00:00`), to: new Date(`${range.to}T00:00:00`) });
                      setPicking(true);
                    }}
                    className="justify-between"
                  >
                    Custom range
                    {typeof range !== "number" && <Icon icon={Tick02Icon} className="size-3.5" />}
                  </DropdownMenuItem>
                </>
              )}
            </DropdownMenuContent>
          </DropdownMenu>
        }
      />

      <Section>
        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
          <Stat label="Cost" value={inr(t.inr)} hint="at Sarvam prices" />
          <Stat label="Tokens" value={num(t.input + t.output)} hint={`${num(t.input)} in · ${num(t.output)} out`} />
          <Stat label="Model calls" value={num(t.calls)} />
          <Stat label="Tool calls" value={num(t.tools)} />
        </div>

        <div className="rounded-card bg-card p-4 ring-1 ring-border/70">
          <div className="mb-3 flex items-baseline justify-between">
            <span className="text-[14px] font-medium">Tokens a day</span>
            <span className="flex items-center gap-3 text-[12px] text-muted-foreground">
              <Legend className="bg-primary" label="Input" />
              <Legend className="bg-primary/35" label="Output" />
            </span>
          </div>
          <div className="h-52">
            {days === null ? (
              <div className="h-full animate-pulse rounded-inner bg-secondary/60" />
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={chart} margin={{ top: 4, right: 0, bottom: 0, left: 0 }} barCategoryGap={long ? 1 : 3}>
                  <CartesianGrid vertical={false} stroke="var(--border)" strokeOpacity={0.6} />
                  <XAxis dataKey="day" tickLine={false} axisLine={false} tick={{ fontSize: 11, fill: "var(--muted-foreground)" }} interval="preserveStartEnd" minTickGap={24} />
                  <YAxis tickLine={false} axisLine={false} width={40} tick={{ fontSize: 11, fill: "var(--muted-foreground)" }} tickFormatter={(v: number) => num(v)} />
                  <Tooltip cursor={{ fill: "var(--secondary)", opacity: 0.6 }} content={<ChartTip />} />
                  <Bar dataKey="input" stackId="t" fill="var(--primary)" radius={[0, 0, 0, 0]} />
                  <Bar dataKey="output" stackId="t" fill="color-mix(in oklch, var(--primary) 35%, transparent)" radius={[3, 3, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>
      </Section>

      <Section title="By model">
        <Table
          head={["Model", "Calls", "Input", "Output", "Cost"]}
          rows={modelRows.map(([m, u]) => [m === "unknown" ? "Earlier calls" : m, num(u.calls), num(u.input), num(u.output), inr(u.inr)])}
          empty="No model calls in this period."
        />
      </Section>

      <Section title="Tool calls">
        {toolRows.length ? (
          <div className="grid gap-1 rounded-card bg-card p-2 ring-1 ring-border/70">
            {toolRows.map(([k, n]) => (
              <div key={k} className="relative flex items-center gap-3 overflow-hidden rounded-inner px-3 py-2 text-[13.5px]">
                <div className="absolute inset-y-0 left-0 rounded-inner bg-secondary/70" style={{ width: `${(n / topTool) * 100}%` }} />
                <span className="relative min-w-0 flex-1 truncate">{toolName(k)}</span>
                <span className="relative tabular-nums text-muted-foreground">{num(n)}</span>
              </div>
            ))}
          </div>
        ) : (
          <Empty text="No tool calls in this period." />
        )}
      </Section>

      <Section title="Characters">
        <div className="grid grid-cols-2 gap-2.5">
          <Stat label="You wrote" value={num(t.user)} hint="characters" />
          <Stat label="Reco wrote" value={num(t.reco)} hint="characters" />
        </div>
      </Section>
    </>
  );
}

function Stat({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div className="rounded-card bg-card px-4 py-3.5 ring-1 ring-border/70">
      <div className="text-[12px] text-muted-foreground">{label}</div>
      <div className="mt-1 font-serif text-[22px] leading-tight font-medium tabular-nums">{value}</div>
      {hint && <div className="mt-0.5 truncate text-[11.5px] text-muted-foreground">{hint}</div>}
    </div>
  );
}

function Legend({ className, label }: { className: string; label: string }) {
  return (
    <span className="flex items-center gap-1.5">
      <span className={cn("size-2 rounded-[3px]", className)} />
      {label}
    </span>
  );
}

function ChartTip({ active, payload, label }: { active?: boolean; payload?: { payload: { input: number; output: number; inr: number } }[]; label?: string }) {
  if (!active || !payload?.length) return null;
  const p = payload[0].payload;
  return (
    <div className="rounded-xl bg-popover px-3 py-2 text-[12px] text-popover-foreground shadow-lg ring-1 ring-border/70">
      <div className="mb-1 font-medium">{label}</div>
      <div className="grid grid-cols-[auto_auto] gap-x-4 gap-y-0.5 tabular-nums">
        <span className="text-muted-foreground">Input</span>
        <span className="text-right">{num(p.input)}</span>
        <span className="text-muted-foreground">Output</span>
        <span className="text-right">{num(p.output)}</span>
        <span className="text-muted-foreground">Cost</span>
        <span className="text-right">{inr(p.inr)}</span>
      </div>
    </div>
  );
}

function Table({ head, rows, empty }: { head: string[]; rows: string[][]; empty: string }) {
  if (!rows.length) return <Empty text={empty} />;
  return (
    <div className="overflow-x-auto rounded-card bg-card p-2 ring-1 ring-border/70">
      <table className="w-full text-[13.5px]">
        <thead>
          <tr className="text-[12px] text-muted-foreground">
            {head.map((h, i) => (
              <th key={h} className={cn("px-3 pt-1.5 pb-2 font-normal", i ? "text-right" : "text-left")}>
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r[0]} className="[&>td:first-child]:rounded-l-inner [&>td:last-child]:rounded-r-inner odd:bg-secondary/45">
              {r.map((c, i) => (
                <td key={i} className={cn("px-3 py-2", i ? "text-right tabular-nums text-muted-foreground" : "max-w-[220px] truncate font-medium")}>
                  {c}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Empty({ text }: { text: string }) {
  return <div className="rounded-card bg-secondary/40 px-4 py-6 text-center text-[13px] text-muted-foreground">{text}</div>;
}


const isoDay = (d: Date) => new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 10);
