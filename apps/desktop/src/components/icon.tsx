import { HugeiconsIcon } from "@hugeicons/react";
import {
  AlertCircleIcon,
  ArrowDown01Icon,
  ArrowRight01Icon,
  ArrowUp01Icon,
  Cancel01Icon,
  CheckmarkCircle02Icon,
  InformationCircleIcon,
  Loading03Icon,
  Tick02Icon,
} from "@hugeicons/core-free-icons";
import type { ComponentProps } from "react";
import { cn } from "@/lib/utils";

/** Hugeicons icon data, e.g. `Mail01Icon` from @hugeicons/core-free-icons. */
export type IconData = ComponentProps<typeof HugeiconsIcon>["icon"];

/**
 * The one icon component in the app. Hugeicons stroke-rounded, 1.6 stroke at 16px.
 * Size with a `size-*` class; color follows `currentColor`.
 */
export function Icon({
  icon,
  className,
  strokeWidth = 1.6,
}: {
  icon: IconData;
  className?: string;
  strokeWidth?: number;
}) {
  return <HugeiconsIcon icon={icon} strokeWidth={strokeWidth} className={cn("size-4 flex-none", className)} aria-hidden />;
}

// Drop-in replacements for the Lucide names the shadcn primitives import.
type P = { className?: string };
export const CheckIcon = ({ className }: P) => <Icon icon={Tick02Icon} className={className} strokeWidth={2} />;
export const ChevronDownIcon = ({ className }: P) => <Icon icon={ArrowDown01Icon} className={className} />;
export const ChevronUpIcon = ({ className }: P) => <Icon icon={ArrowUp01Icon} className={className} />;
export const ChevronRightIcon = ({ className }: P) => <Icon icon={ArrowRight01Icon} className={className} />;
export const XIcon = ({ className }: P) => <Icon icon={Cancel01Icon} className={className} />;
export const CircleCheckIcon = ({ className }: P) => <Icon icon={CheckmarkCircle02Icon} className={className} />;
export const InfoIcon = ({ className }: P) => <Icon icon={InformationCircleIcon} className={className} />;
export const TriangleAlertIcon = ({ className }: P) => <Icon icon={AlertCircleIcon} className={className} />;
export const OctagonXIcon = ({ className }: P) => <Icon icon={AlertCircleIcon} className={className} />;
export const Loader2Icon = ({ className }: P) => <Icon icon={Loading03Icon} className={className} />;
