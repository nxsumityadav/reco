import { ArrowRight01Icon, CheckmarkCircle02Icon } from "@hugeicons/core-free-icons";
import { useState } from "react";
import { Link, useNavigate } from "react-router";
import { ActionCard } from "@/components/action-card";
import { Icon } from "@/components/icon";
import { BrandLogo } from "@/components/reco";
import { Segmented } from "@/components/segmented";
import { ConnectCard } from "@/components/connect-card";
import { PlanChip } from "@/components/plan-card";
import { HandoffCard, QuestionCard } from "@/components/thread-blocks";
import { useRunner, type Row } from "@/lib/runner";
import { modeMeta, useStore } from "@/lib/store";

type Filter = "all" | "public" | "private" | "forms" | "questions";
const match: Record<Filter, (r: Row) => boolean> = {
  all: () => true,
  public: (r) => r.type === "approval" && ["x", "linkedin", "reddit"].includes(r.channel),
  private: (r) => r.type === "approval" && r.channel === "email",
  forms: (r) => (r.type === "approval" && r.channel === "browser") || r.type === "handoff",
  questions: (r) => r.type === "question",
};

export function ApprovalsRoute() {
  const navigate = useNavigate();
  const { state } = useRunner();
  const { mode } = useStore();
  const [filter, setFilter] = useState<Filter>("all");
  const all = state?.approvals ?? [];
  const list = all.filter((a) => match[filter](a.row));

  return (
    <div className="flex-1 overflow-y-auto">
      <div className="mx-auto max-w-[680px] px-5 pt-16 pb-16 sm:px-6">
        <div className="flex items-baseline gap-3">
          <div className="font-serif text-[28px] leading-tight font-medium tracking-[-0.01em]">Approvals</div>
          {all.length > 0 && <span className="text-[15px] text-muted-foreground tabular-nums">{all.length}</span>}
          <Link to="/settings/general" className="ml-auto rounded-full bg-secondary px-3 py-1 text-[12px] text-secondary-foreground transition-colors hover:bg-accent">
            {modeMeta[mode].short}
          </Link>
        </div>

        {all.length > 0 && (
          <Segmented
            className="mt-6"
            value={filter}
            onChange={setFilter}
            ariaLabel="Filter"
            options={(
              [
                ["all", "All"],
                ["questions", "Questions"],
                ["private", "Emails"],
                ["public", "Posts"],
                ["forms", "Forms"],
              ] as const
            ).map(([f, label]) => {
              const n = all.filter((a) => match[f](a.row)).length;
              return { value: f, label: <>{label}{n > 0 && f !== "all" && <span className="text-muted-foreground tabular-nums">{n}</span>}</> };
            })}
          />
        )}

        {list.length === 0 ? (
          <div className="mt-28 flex flex-col items-center text-center">
            <span className="inline-flex size-14 items-center justify-center rounded-full bg-success/12 text-success">
              <Icon icon={CheckmarkCircle02Icon} className="size-7" strokeWidth={1.5} />
            </span>
            <div className="mt-4 text-[17px] font-medium">All caught up</div>
            <div className="mt-1 text-[14px] text-muted-foreground">Reco will ask here when it needs you</div>
          </div>
        ) : (
          <div className="mt-6 grid gap-8">
            {list.map(({ caseId, row }) => {
              const c = state?.cases.find((x) => x.id === caseId);
              return (
                <section key={row.id} className="grid gap-3 animate-in fade-in slide-in-from-bottom-1">
                  <Link to={`/cases/${caseId}`} className="group flex items-center gap-3">
                    <BrandLogo name={c?.brand || c?.title} className="size-8 rounded-[10px]" />
                    <div className="min-w-0 flex-1 leading-tight">
                      <div className="flex items-center gap-1 text-[14px] font-medium">
                        <span className="truncate">{c?.title ?? "Case"}</span>
                        <Icon icon={ArrowRight01Icon} className="size-3.5 text-muted-foreground opacity-0 transition-opacity group-hover:opacity-100" />
                      </div>
                      <div className="mt-0.5 text-[12px] text-muted-foreground">{c?.brand}</div>
                    </div>
                  </Link>
                  {row.type === "approval" ? (
                    <ActionCard caseId={caseId} row={row} />
                  ) : row.type === "question" ? (
                    <div className="-ml-9">
                      <QuestionCard caseId={caseId} row={row} />
                    </div>
                  ) : row.type === "connect" ? (
                    <ConnectCard caseId={caseId} row={row} />
                  ) : row.type === "plan" ? (
                    <PlanChip row={row} onOpen={() => navigate(`/cases/${caseId}`)} />
                  ) : row.type === "handoff" ? (
                    <div className="-ml-9">
                      <HandoffCard caseId={caseId} row={row} />
                    </div>
                  ) : null}
                </section>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
