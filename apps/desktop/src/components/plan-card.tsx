import { ArrowRight01Icon, Cancel01Icon, PencilEdit02Icon, Tick02Icon, UserIcon } from "@hugeicons/core-free-icons";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { DocEditor } from "@/components/doc-editor";
import { SparkSpinner, shimmerText } from "@/components/spark-spinner";
import { FileTypeIcon } from "@/components/file-type-icon";
import { Icon } from "@/components/icon";
import { Button } from "@/components/ui/button";
import { errorText } from "@/lib/native";
import { useRunner, type Row } from "@/lib/runner";
import { cn } from "@/lib/utils";

type Plan = Extract<Row, { type: "plan" }>;

/** The plan as markdown. Older plans were a list of steps. */
const planText = (row: Plan) => row.plan ?? (row.steps ?? []).map((s, i) => `${i + 1}. ${s}`).join("\n");

const statusText = (row: Plan) => {
  if (row.status === "changes") return "Plan · changes asked";
  if (row.status !== "approved") return "Plan";
  if (row.held) return "Plan · on hold";
  const total = row.steps?.length ?? 0;
  const done = row.progress?.filter((p) => p === "done" || p === "skipped").length ?? 0;
  return total && done === total ? "Plan · done" : "Plan · in progress";
};

/** The plan's to-do steps, ticked off as Reco works, like Claude's task list. */
function Steps({ row }: { row: Plan }) {
  if (!row.steps?.length) return null;
  return (
    <div className="mb-3 rounded-card bg-card px-5 py-4 shadow-[0_0_0_1px_var(--border)]">
      <div className="mb-2.5 text-[12px] font-medium text-muted-foreground">Steps</div>
      <ol className="grid gap-2">
        {row.steps.map((s, i) => {
          const p = row.progress?.[i] ?? "todo";
          return (
            <li key={i} className="flex items-start gap-2.5 text-[13.5px] leading-snug">
              <span className="mt-px inline-flex size-[18px] flex-none items-center justify-center">
                {p === "done" ? (
                  <span className="inline-flex size-[18px] items-center justify-center rounded-full bg-success text-white animate-in zoom-in-50 duration-200">
                    <Icon icon={Tick02Icon} className="size-3" strokeWidth={2.6} />
                  </span>
                ) : p === "yours" ? (
                  <span className="inline-flex size-[18px] items-center justify-center rounded-full bg-primary/15 text-primary">
                    <Icon icon={UserIcon} className="size-3" strokeWidth={2.4} />
                  </span>
                ) : p === "doing" ? (
                  <SparkSpinner active={!row.held} />
                ) : (
                  <span className={cn("size-[15px] rounded-full", p === "skipped" ? "bg-muted-foreground/25" : "shadow-[inset_0_0_0_1.5px_color-mix(in_oklch,var(--foreground)_25%,transparent)]")} />
                )}
              </span>
              <span className={cn(p === "done" && "text-muted-foreground", p === "skipped" && "text-muted-foreground line-through", p === "doing" && cn("font-medium", !row.held && shimmerText))}>
                {s}
                {p === "yours" && <span className="ml-1.5 text-[12px] text-muted-foreground">· You're doing this</span>}
              </span>
            </li>
          );
        })}
      </ol>
    </div>
  );
}

/** In the conversation: a compact card that opens the plan in the side panel. */
export function PlanChip({ row, onOpen }: { row: Plan; onOpen: () => void }) {
  return (
    <button
      type="button"
      onClick={onOpen}
      className="lift group flex w-full items-center gap-3 rounded-card bg-card p-3 text-left ring-1 ring-border/70"
    >
      <span className="inline-flex size-10 flex-none items-center justify-center rounded-inner bg-secondary/60">
        <FileTypeIcon kind="plan" className="h-7 w-[21px]" />
      </span>
      <span className="min-w-0 flex-1 leading-tight">
        <span className="block truncate text-[14px] font-medium">{row.title}</span>
        <span className="mt-0.5 block text-xs text-muted-foreground">{statusText(row)}</span>
      </span>
      <Icon icon={ArrowRight01Icon} className="size-4 text-muted-foreground transition-transform group-hover:translate-x-0.5" />
    </button>
  );
}

/**
 * The plan in the side panel, written like a short document: Goal, What I know, Approach, If they
 * don't respond, What I need from you, Done when. Edit it in place (⌘B, ⌘I, lists), then approve.
 * Nothing goes to a brand until you do.
 */
export function PlanPanel({ caseId, row, onClose, onAskChanges }: { caseId: string; row: Plan; onClose: () => void; onAskChanges: () => void }) {
  const { api } = useRunner();
  const original = useMemo(() => planText(row), [row]);
  const [draft, setDraft] = useState(original);
  const [busy, setBusy] = useState(false);
  const pending = row.status === "pending";
  const edited = draft.trim() !== original.trim();

  const approve = async () => {
    if (!api || busy) return;
    setBusy(true);
    try {
      await api.plan(caseId, row.id, true, edited ? draft : undefined);
      toast("Plan approved", { description: "Reco will follow it and ask before anything goes out." });
    } catch (e) {
      toast.error(errorText(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex h-14 flex-none items-center gap-3 pr-2 pl-4">
        <FileTypeIcon kind="plan" className="h-7 w-[21px]" />
        <div className="min-w-0 flex-1 leading-tight">
          <div className="truncate text-[13px] font-medium">{row.title}</div>
          <div className="text-[11px] text-muted-foreground">{statusText(row)}</div>
        </div>
        <Button variant="ghost" size="icon-sm" className="text-muted-foreground" aria-label="Close" onClick={onClose}>
          <Icon icon={Cancel01Icon} />
        </Button>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto px-3 pb-3">
        <Steps row={row} />
        <article className="min-h-full rounded-card bg-card px-7 py-6 shadow-[0_0_0_1px_var(--border)] sm:px-8">
          <div className="mb-4 font-serif text-[22px] leading-tight font-medium tracking-[-0.01em]">{row.title}</div>
          <DocEditor key={row.id} value={original} onChange={setDraft} editable={pending} placeholder="Write the plan…" className="plan-doc text-[14.5px]" />
          {!pending && row.note && <p className="mt-5 text-[13px] text-muted-foreground">You asked: {row.note}</p>}
        </article>
      </div>

      {pending && (
        <div className="flex flex-none items-center gap-2 px-3 pb-3">
          <Button className="h-10 flex-1 rounded-xl" disabled={busy || !draft.trim()} onClick={() => void approve()}>
            <Icon icon={Tick02Icon} className="size-4" strokeWidth={2} />
            {edited ? "Approve edited plan" : "Approve plan"}
          </Button>
          <Button variant="secondary" className="h-10 flex-1 rounded-xl" onClick={onAskChanges}>
            <Icon icon={PencilEdit02Icon} className="size-4" />
            Ask for changes
          </Button>
        </div>
      )}
    </div>
  );
}
