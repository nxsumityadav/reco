import { ArrowRight01Icon, Cancel01Icon, PencilEdit02Icon, Task01Icon, Tick02Icon } from "@hugeicons/core-free-icons";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { DocEditor } from "@/components/doc-editor";
import { Icon } from "@/components/icon";
import { Button } from "@/components/ui/button";
import { errorText } from "@/lib/native";
import { useRunner, type Row } from "@/lib/runner";
import { cn } from "@/lib/utils";

type Plan = Extract<Row, { type: "plan" }>;

/** The plan as markdown. Older plans were a list of steps. */
const planText = (row: Plan) => row.plan ?? (row.steps ?? []).map((s, i) => `${i + 1}. ${s}`).join("\n");

const statusText = (row: Plan) => (row.status === "approved" ? "Plan · approved" : row.status === "changes" ? "Plan · changes asked" : "Plan");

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
        <span className={cn("inline-flex size-7 flex-none items-center justify-center rounded-lg", pending ? "grad-accent" : "bg-secondary")}>
          <Icon icon={Task01Icon} className="size-4" />
        </span>
        <div className="min-w-0 flex-1 leading-tight">
          <div className="truncate text-[13px] font-medium">{row.title}</div>
          <div className="text-[11px] text-muted-foreground">{statusText(row)}</div>
        </div>
        <Button variant="ghost" size="icon-sm" className="text-muted-foreground" aria-label="Close" onClick={onClose}>
          <Icon icon={Cancel01Icon} />
        </Button>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto px-3 pb-3">
        <article className="min-h-full rounded-2xl bg-card px-7 py-6 shadow-[0_0_0_1px_var(--border)] sm:px-8">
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
