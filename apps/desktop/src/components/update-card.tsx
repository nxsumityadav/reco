import { Cancel01Icon, Download04Icon, Refresh01Icon } from "@hugeicons/core-free-icons";
import { Icon } from "@/components/icon";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { useUpdater } from "@/lib/updater";

/** Sits above the profile in the sidebar when a new version is out. */
export function UpdateCard() {
  const { state, install, restart, dismiss } = useUpdater();
  if (state.kind !== "available" && state.kind !== "downloading" && state.kind !== "ready") return null;

  return (
    <div className="grad-card arrive mx-0.5 mb-2 rounded-2xl p-3">
      <div className="flex items-start gap-2.5">
        <span className="pop grad-accent inline-flex size-8 flex-none items-center justify-center rounded-[10px]">
          <Icon icon={state.kind === "ready" ? Refresh01Icon : Download04Icon} className="size-4" strokeWidth={2} />
        </span>
        <div className="min-w-0 flex-1 leading-tight">
          <div className="text-[13px] font-medium">
            {state.kind === "ready" ? "Ready to restart" : `Reco ${state.version} is out`}
          </div>
          <div className="mt-0.5 truncate text-[11px] text-muted-foreground">
            {state.kind === "available" && (state.notes ?? "A new version is available")}
            {state.kind === "downloading" && `Downloading… ${Math.round(state.progress * 100)}%`}
            {state.kind === "ready" && "Restart to finish updating"}
          </div>
        </div>
        {state.kind === "available" && (
          <button
            type="button"
            onClick={dismiss}
            aria-label="Later"
            className="-mt-0.5 -mr-0.5 inline-flex size-6 flex-none items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-background/60 hover:text-foreground"
          >
            <Icon icon={Cancel01Icon} className="size-3.5" />
          </button>
        )}
      </div>

      {state.kind === "downloading" ? (
        <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-background/70">
          <div className="grad-accent h-full rounded-full transition-[width] duration-200" style={{ width: `${Math.max(4, state.progress * 100)}%` }} />
        </div>
      ) : (
        <button
          type="button"
          onClick={state.kind === "ready" ? restart : install}
          className="grad-button mt-3 inline-flex h-8 w-full items-center justify-center gap-1.5 rounded-[10px] text-[13px] font-medium"
        >
          <Icon icon={state.kind === "ready" ? Refresh01Icon : Download04Icon} className="size-3.5" strokeWidth={2} />
          {state.kind === "ready" ? "Restart now" : "Update"}
        </button>
      )}
    </div>
  );
}

/** Collapsed rail: a dot that opens the same flow. */
export function UpdateDot() {
  const { state, install, restart } = useUpdater();
  if (state.kind !== "available" && state.kind !== "ready" && state.kind !== "downloading") return null;
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <button
          type="button"
          onClick={state.kind === "ready" ? restart : install}
          aria-label={state.kind === "ready" ? "Restart to update" : `Update to ${state.version}`}
          className="pop grad-accent relative mb-1.5 inline-flex size-9 items-center justify-center rounded-xl transition-[filter] hover:brightness-110"
        >
          <Icon icon={state.kind === "ready" ? Refresh01Icon : Download04Icon} className="size-[18px]" />
        </button>
      </TooltipTrigger>
      <TooltipContent side="right">
        {state.kind === "ready" ? "Restart to update" : state.kind === "downloading" ? "Downloading update" : `Update to ${state.version}`}
      </TooltipContent>
    </Tooltip>
  );
}
