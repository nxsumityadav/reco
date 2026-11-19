import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { errorText } from "@/lib/native";
import { useRunner, type CaseRow } from "@/lib/runner";
import { cn } from "@/lib/utils";

/** Rename, pause, resolve and delete, shared by the sidebar's right-click menu and the case header. */
export function useCaseActions() {
  const { api, refresh } = useRunner();
  const navigate = useNavigate();
  const [renaming, setRenaming] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<CaseRow | null>(null);

  const patch = async (id: string, p: Partial<CaseRow>, done?: string) => {
    try {
      await api?.patchCase(id, p);
      await refresh();
      if (done) toast(done);
    } catch (e) {
      toast.error(errorText(e));
    }
  };

  return {
    renaming,
    startRename: (id: string) => setRenaming(id),
    finishRename: async (c: CaseRow, title: string) => {
      setRenaming(null);
      const t = title.trim();
      if (t && t !== c.title) await patch(c.id, { title: t });
    },
    cancelRename: () => setRenaming(null),
    togglePause: (c: CaseRow) => patch(c.id, { paused: !c.paused }, c.paused ? "Case resumed" : "Case paused"),
    toggleResolved: (c: CaseRow) => patch(c.id, { status: c.status === "resolved" ? "waiting" : "resolved" }, c.status === "resolved" ? "Case reopened" : "Marked as resolved"),
    askDelete: (c: CaseRow) => setDeleting(c),
    deleteDialog: (
      <Dialog open={!!deleting} onOpenChange={(o) => !o && setDeleting(null)}>
        <DialogContent className="gap-0 p-0 sm:max-w-[400px]" showCloseButton={false}>
          <div className="p-6">
            <DialogTitle className="text-[16px] font-medium">Delete this case?</DialogTitle>
            <DialogDescription className="mt-2 text-[13px] leading-relaxed">
              “{deleting?.title}” and its files are removed from this Mac. Emails and posts already sent stay where they are.
            </DialogDescription>
            <div className="mt-6 flex justify-end gap-2">
              <Button variant="ghost" onClick={() => setDeleting(null)}>
                Cancel
              </Button>
              <Button
                className="bg-destructive text-white hover:bg-[color-mix(in_oklch,var(--destructive),black_10%)]"
                onClick={async () => {
                  const c = deleting!;
                  setDeleting(null);
                  try {
                    await api?.deleteCase(c.id);
                    await refresh();
                    navigate("/", { replace: true });
                    toast("Case deleted");
                  } catch (e) {
                    toast.error(errorText(e));
                  }
                }}
              >
                Delete
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    ),
  };
}

/** Inline title editor: Enter saves, Escape cancels, clicking away saves. */
export function RenameInput({ initial, onDone, onCancel, className }: { initial: string; onDone: (v: string) => void; onCancel: () => void; className?: string }) {
  const [v, setV] = useState(initial);
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => {
    ref.current?.focus();
    ref.current?.select();
  }, []);
  return (
    <input
      ref={ref}
      value={v}
      maxLength={80}
      onChange={(e) => setV(e.target.value)}
      onClick={(e) => e.stopPropagation()}
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.key === "Enter") onDone(v);
        if (e.key === "Escape") onCancel();
      }}
      onBlur={() => onDone(v)}
      aria-label="Case name"
      className={cn("min-w-0 flex-1 rounded-md bg-background px-1.5 py-0.5 text-[13px] outline-none ring-2 ring-primary/50", className)}
    />
  );
}
