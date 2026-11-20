import { HugeiconsIcon } from "@hugeicons/react";
import type { ComponentProps } from "react";

export type IconData = ComponentProps<typeof HugeiconsIcon>["icon"];

/** Hugeicons only, stroke-rounded at 1.6, sized by class, colored by currentColor. */
export function Icon({ icon, className = "size-4", strokeWidth = 1.6 }: { icon: IconData; className?: string; strokeWidth?: number }) {
  return <HugeiconsIcon icon={icon} strokeWidth={strokeWidth} className={`flex-none ${className}`} aria-hidden />;
}
