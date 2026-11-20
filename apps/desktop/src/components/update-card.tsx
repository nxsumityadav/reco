import { Cancel01Icon, Refresh01Icon } from "@hugeicons/core-free-icons";
import { Icon } from "@/components/icon";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { useUpdater } from "@/lib/updater";

/** Sits above the profile once an update has been downloaded and installed. One button: Restart. */
export function UpdateCard() {
  const { state, restart, dismiss } = useUpdater();
  if (state.kind !== "ready") return null;

  return (
    <div className="grad-card arrive mx-0.5 mb-2 rounded-2xl p-3">
      <div className="flex items-start gap-2.5">
        <span className="pop grad-accent inline-flex size-8 flex-none items-center justify-center rounded-[10px]">
          <Icon icon={Refresh01Icon} className="size-4" strokeWidth={2} />
        </span>
        <div className="min-w-0 flex-1 leading-tight">
          <div className="text-[13px] font-medium">Reco {state.version} is ready</div>
          <div className="mt-0.5 truncate text-[11px] text-muted-foreground">{state.notes ?? "Restart to start using it"}</div>
        </div>
        <button
          type="button"
          onClick={dismiss}
          aria-label="Later"
          className="-mt-0.5 -mr-0.5 inline-flex size-6 flex-none items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-background/60 hover:text-foreground"
        >
          <Icon icon={Cancel01Icon} className="size-3.5" />
        </button>
      </div>
      <button
        type="button"
        onClick={restart}
        className="grad-button mt-3 inline-flex h-8 w-full items-center justify-center gap-1.5 rounded-[10px] text-[13px] font-medium"
      >
        <Icon icon={Refresh01Icon} className="size-3.5" strokeWidth={2} />
        Restart
      </button>
    </div>
  );
}

/** Collapsed rail: a dot that restarts into the new version. */
export function UpdateDot() {
  const { state, restart } = useUpdater();
  if (state.kind !== "ready") return null;
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <button
          type="button"
          onClick={restart}
          aria-label={`Restart to use Reco ${state.version}`}
          className="pop grad-accent relative mb-1.5 inline-flex size-9 items-center justify-center rounded-xl transition-[filter] hover:brightness-110"
        >
          <Icon icon={Refresh01Icon} className="size-[18px]" />
        </button>
      </TooltipTrigger>
      <TooltipContent side="right">Restart to use Reco {state.version}</TooltipContent>
    </Tooltip>
  );
}
