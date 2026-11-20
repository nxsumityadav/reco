import { Add01Icon, ArrowRight01Icon, Cancel01Icon, DragDropVerticalIcon, Task01Icon, Tick02Icon } from "@hugeicons/core-free-icons";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Icon } from "@/components/icon";
import { Button } from "@/components/ui/button";
import { errorText } from "@/lib/native";
import { useRunner, type Row } from "@/lib/runner";
import { cn } from "@/lib/utils";

type Plan = Extract<Row, { type: "plan" }>;

/** In the conversation: a compact card that opens the plan in the side panel. */
export function PlanChip({ row, onOpen }: { row: Plan; onOpen: () => void }) {
  const pending = row.status === "pending";
  return (
    <button
      type="button"
      onClick={onOpen}
      className="lift group flex w-full items-center gap-3 rounded-2xl bg-card p-3 text-left ring-1 ring-border/70"
    >
      <span className={cn("inline-flex size-10 flex-none items-center justify-center rounded-xl", pending ? "grad-accent" : "bg-secondary text-foreground")}>
        <Icon icon={Task01Icon} className="size-[18px]" />
      </span>
      <span className="min-w-0 flex-1 leading-tight">
        <span className="block truncate text-[14px] font-medium">{row.title}</span>
        <span className="mt-0.5 block text-xs text-muted-foreground">
          {pending ? "Plan · waiting for your OK" : row.status === "approved" ? "Plan · approved" : "Plan · changes asked"} · {row.steps.length} steps
        </span>
      </span>
      <Icon icon={ArrowRight01Icon} className="size-4 text-muted-foreground transition-transform group-hover:translate-x-0.5" />
    </button>
  );
}

/**
 * The plan in the side panel. Nothing goes to a brand until you approve it. Edit a step by
 * clicking it, drag the handle to reorder, add or remove steps, or say what to change.
 */
export function PlanPanel({ caseId, row, onClose }: { caseId: string; row: Plan; onClose: () => void }) {
  const { api } = useRunner();
  const [steps, setSteps] = useState(row.steps);
  const [asking, setAsking] = useState(false);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [drag, setDrag] = useState<number | null>(null);
  const [over, setOver] = useState<number | null>(null);
  const pending = row.status === "pending";
  const edited = JSON.stringify(steps.map((s) => s.trim()).filter(Boolean)) !== JSON.stringify(row.steps);

  useEffect(() => setSteps(row.steps), [row.id, row.steps]);

  const send = async (approved: boolean) => {
    if (!api || busy) return;
    setBusy(true);
    try {
      await api.plan(caseId, row.id, approved, edited ? steps : undefined, approved ? undefined : note.trim() || undefined);
      setAsking(false);
      if (approved) toast("Plan approved", { description: "Reco will follow it and ask before anything goes out." });
    } catch (e) {
      toast.error(errorText(e));
    } finally {
      setBusy(false);
    }
  };

  const move = (from: number, to: number) =>
    setSteps((all) => {
      const next = [...all];
      const [x] = next.splice(from, 1);
      next.splice(to, 0, x);
      return next;
    });

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex h-14 flex-none items-center gap-3 pr-2 pl-4">
        <span className={cn("inline-flex size-7 flex-none items-center justify-center rounded-lg", pending ? "grad-accent" : "bg-secondary")}>
          <Icon icon={Task01Icon} className="size-4" />
        </span>
        <div className="min-w-0 flex-1 leading-tight">
          <div className="truncate text-[13px] font-medium">{row.title}</div>
          <div className="text-[11px] text-muted-foreground">
            {pending ? "Plan · waiting for your OK" : row.status === "approved" ? "Plan · approved" : "Plan · changes asked"}
          </div>
        </div>
        <Button variant="ghost" size="icon-sm" className="text-muted-foreground" aria-label="Close" onClick={onClose}>
          <Icon icon={Cancel01Icon} />
        </Button>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto px-3 pb-3">
        <div className="min-h-full rounded-2xl bg-card px-5 py-5 shadow-[0_0_0_1px_var(--border)] sm:px-6">
          <ol className="grid gap-1">
            {steps.map((s, i) => (
              <li
                key={i}
                draggable={pending}
                onDragStart={(e) => {
                  setDrag(i);
                  e.dataTransfer.effectAllowed = "move";
                }}
                onDragOver={(e) => {
                  if (drag === null) return;
                  e.preventDefault();
                  setOver(i);
                }}
                onDrop={(e) => {
                  e.preventDefault();
                  if (drag !== null && drag !== i) move(drag, i);
                  setDrag(null);
                  setOver(null);
                }}
                onDragEnd={() => {
                  setDrag(null);
                  setOver(null);
                }}
                className={cn(
                  "group relative flex items-start gap-2 rounded-xl py-1.5 pr-1 pl-1 transition-colors",
                  drag === i && "opacity-40",
                  over === i && drag !== null && drag !== i && "bg-accent",
                )}
              >
                {pending && (
                  <span className="mt-[5px] inline-flex size-5 flex-none cursor-grab items-center justify-center text-muted-foreground/50 opacity-0 transition-opacity group-hover:opacity-100 active:cursor-grabbing" aria-hidden>
                    <Icon icon={DragDropVerticalIcon} className="size-4" />
                  </span>
                )}
                <span className="mt-[5px] inline-flex size-5 flex-none items-center justify-center rounded-full bg-secondary text-[11px] font-semibold tabular-nums text-muted-foreground">
                  {i + 1}
                </span>
                {pending ? (
                  <textarea
                    value={s}
                    rows={1}
                    ref={(t) => {
                      if (t) {
                        t.style.height = "auto";
                        t.style.height = `${t.scrollHeight}px`;
                      }
                    }}
                    onChange={(e) => setSteps((all) => all.map((x, j) => (j === i ? e.target.value : x)))}
                    className="min-w-0 flex-1 resize-none rounded-lg bg-transparent px-2 py-1 text-[14px] leading-relaxed outline-none hover:bg-secondary/60 focus:bg-secondary/60"
                  />
                ) : (
                  <span className="min-w-0 flex-1 px-2 py-1 text-[14px] leading-relaxed">{s}</span>
                )}
                {pending && steps.length > 1 && (
                  <button
                    type="button"
                    aria-label={`Remove step ${i + 1}`}
                    onClick={() => setSteps((all) => all.filter((_, j) => j !== i))}
                    className="mt-1 inline-flex size-6 flex-none items-center justify-center rounded-md text-muted-foreground opacity-0 transition-opacity group-hover:opacity-100 hover:bg-secondary hover:text-foreground"
                  >
                    <Icon icon={Cancel01Icon} className="size-3.5" />
                  </button>
                )}
              </li>
            ))}
          </ol>
          {pending && (
            <button
              type="button"
              onClick={() => setSteps((all) => [...all, ""])}
              className="mt-2 ml-[52px] inline-flex items-center gap-1.5 text-[13px] text-muted-foreground hover:text-foreground"
            >
              <Icon icon={Add01Icon} className="size-3.5" />
              Add a step
            </button>
          )}
          {!pending && row.note && <p className="mt-4 text-[13px] text-muted-foreground">You asked: {row.note}</p>}
        </div>
      </div>

      {pending && (
        <div className="flex-none px-3 pb-3">
          {asking && (
            <textarea
              autoFocus
              value={note}
              onChange={(e) => setNote(e.target.value)}
              rows={2}
              placeholder="What should change? e.g. Email the grievance officer first"
              className="mb-2 block w-full resize-none rounded-xl bg-card p-3 text-[14px] leading-relaxed shadow-[0_0_0_1px_var(--border)] outline-none focus:ring-2 focus:ring-ring/40"
            />
          )}
          <div className="flex items-center gap-2">
            <Button className="h-10 flex-1 rounded-xl" disabled={busy || !steps.some((s) => s.trim())} onClick={() => void send(true)}>
              <Icon icon={Tick02Icon} className="size-4" strokeWidth={2} />
              {edited ? "Approve edited plan" : "Approve plan"}
            </Button>
            {asking ? (
              <Button variant="secondary" className="h-10 rounded-xl" disabled={busy || !note.trim()} onClick={() => void send(false)}>
                Send changes
              </Button>
            ) : (
              <Button variant="ghost" className="h-10 rounded-xl text-muted-foreground" onClick={() => setAsking(true)}>
                Ask for changes
              </Button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
