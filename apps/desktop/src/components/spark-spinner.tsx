import { Loading03Icon } from "@hugeicons/core-free-icons";
import { Icon } from "@/components/icon";
import { cn } from "@/lib/utils";

/** The one spinner for "Reco is on this step": the plan panel, the active-plan strip and its list. */
export function SparkSpinner({ className }: { active?: boolean; className?: string }) {
  return <Icon icon={Loading03Icon} className={cn("size-4 flex-none animate-spin text-primary", className)} />;
}

/** The shimmering text for the active step, everywhere it appears. */
export const shimmerText =
  "bg-gradient-to-r from-muted-foreground via-foreground to-muted-foreground bg-[length:200%_100%] bg-clip-text text-transparent [animation:reco-shimmer_2s_linear_infinite]";
