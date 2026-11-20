import { useEffect, useState } from "react";
import { useNavigate } from "react-router";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";

/** Every keyboard shortcut Reco has, in the order the shortcuts window lists them. */
export const SHORTCUTS: { group: string; items: { keys: string[]; label: string }[] }[] = [
  {
    group: "Messages",
    items: [
      { keys: ["Enter"], label: "Send" },
      { keys: ["⇧", "Enter"], label: "New line" },
      { keys: ["⌘", "D"], label: "Start or stop dictation" },
      { keys: ["Esc"], label: "Cancel dictation" },
    ],
  },
  {
    group: "Cases",
    items: [
      { keys: ["⌘", "N"], label: "New case" },
      { keys: ["⌘", "B"], label: "Show or hide the sidebar" },
    ],
  },
  {
    group: "Reco",
    items: [
      { keys: ["⌘", ","], label: "Settings" },
      { keys: ["⌘", "/"], label: "Keyboard shortcuts" },
    ],
  },
];

/** Opens the shortcuts window from anywhere (the account menu, ⌘/). */
export const openShortcuts = () => window.dispatchEvent(new Event("reco:shortcuts"));

/** App-wide shortcuts. ⌘D is handled by the message box, which knows whether it's listening. */
export function useAppShortcuts({ toggleSidebar }: { toggleSidebar: () => void }) {
  const navigate = useNavigate();
  useEffect(() => {
    const on = (e: KeyboardEvent) => {
      if (!e.metaKey || e.ctrlKey || e.altKey) return;
      const k = e.key.toLowerCase();
      if (k === "n" && !e.shiftKey) {
        e.preventDefault();
        navigate("/");
        // The home message box takes focus once it's on screen.
        setTimeout(() => window.dispatchEvent(new Event("reco:focus-composer")), 60);
      } else if (k === "b") {
        e.preventDefault();
        toggleSidebar();
      } else if (k === ",") {
        e.preventDefault();
        navigate("/settings/general");
      } else if (k === "/") {
        e.preventDefault();
        openShortcuts();
      } else if (k === "d") {
        e.preventDefault();
        window.dispatchEvent(new Event("reco:dictate"));
      }
    };
    window.addEventListener("keydown", on);
    return () => window.removeEventListener("keydown", on);
  }, [navigate, toggleSidebar]);
}

export function Kbd({ children }: { children: string }) {
  return (
    <kbd className="inline-flex h-6 min-w-6 items-center justify-center rounded-md bg-secondary px-1.5 font-sans text-[12px] font-medium text-foreground shadow-[inset_0_-1px_0_var(--border)]">
      {children}
    </kbd>
  );
}

/** The shortcuts window: what each key does. Mounted once, opened by event. */
export function ShortcutsDialog() {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const on = () => setOpen(true);
    window.addEventListener("reco:shortcuts", on);
    return () => window.removeEventListener("reco:shortcuts", on);
  }, []);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent className="gap-0 p-0 sm:max-w-[420px]">
        <div className="px-6 pt-6 pb-2">
          <DialogTitle className="text-[16px] font-medium">Keyboard shortcuts</DialogTitle>
          <DialogDescription className="mt-1 text-[13px]">Work without the mouse.</DialogDescription>
        </div>
        <div className="flex flex-col gap-4 px-6 pt-2 pb-6">
          {SHORTCUTS.map((g) => (
            <div key={g.group}>
              <div className="pb-1 text-[12px] font-medium text-muted-foreground">{g.group}</div>
              {g.items.map((s) => (
                <div key={s.label} className="flex items-center justify-between gap-4 py-1.5 text-[13px]">
                  <span>{s.label}</span>
                  <span className="flex flex-none items-center gap-1">
                    {s.keys.map((k) => (
                      <Kbd key={k}>{k}</Kbd>
                    ))}
                  </span>
                </div>
              ))}
            </div>
          ))}
        </div>
      </DialogContent>
    </Dialog>
  );
}
