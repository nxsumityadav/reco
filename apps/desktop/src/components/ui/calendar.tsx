import { ArrowLeft01Icon, ArrowRight01Icon } from "@hugeicons/core-free-icons";
import { DayPicker, type DayPickerProps } from "react-day-picker";
import { Icon } from "@/components/icon";
import { cn } from "@/lib/utils";

/** shadcn-style calendar on react-day-picker, with Hugeicons chevrons and Reco's radii. */
export function Calendar({ className, classNames, ...props }: DayPickerProps) {
  return (
    <DayPicker
      showOutsideDays
      className={cn("p-1", className)}
      classNames={{
        months: "relative flex flex-col",
        month: "grid gap-2",
        month_caption: "flex h-8 items-center justify-center",
        caption_label: "text-[13px] font-medium",
        nav: "absolute inset-x-0 top-0 flex h-8 items-center justify-between",
        button_previous: "inline-flex size-7 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-accent hover:text-foreground disabled:opacity-30",
        button_next: "inline-flex size-7 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-accent hover:text-foreground disabled:opacity-30",
        month_grid: "w-full border-collapse",
        weekdays: "flex",
        weekday: "w-8 pb-1 text-center text-[11px] font-normal text-muted-foreground",
        week: "mt-0.5 flex",
        day: "group/day relative size-8 p-0 text-center text-[12.5px]",
        day_button:
          "inline-flex size-8 items-center justify-center rounded-lg tabular-nums transition-colors hover:bg-accent group-data-[selected]/day:hover:bg-transparent disabled:pointer-events-none",
        selected: "bg-primary/15 text-foreground",
        range_start: "rounded-l-lg bg-primary/15 [&>button]:bg-primary [&>button]:text-primary-foreground",
        range_end: "rounded-r-lg bg-primary/15 [&>button]:bg-primary [&>button]:text-primary-foreground",
        range_middle: "rounded-none",
        today: "font-semibold text-primary",
        outside: "text-muted-foreground/40",
        disabled: "text-muted-foreground/30",
        hidden: "invisible",
        ...classNames,
      }}
      components={{
        Chevron: ({ orientation }) => <Icon icon={orientation === "left" ? ArrowLeft01Icon : ArrowRight01Icon} className="size-4" />,
      }}
      {...props}
    />
  );
}
