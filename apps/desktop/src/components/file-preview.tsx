import {
  BrowserIcon,
  Copy01Icon,
  Download01Icon,
  File01Icon,
  Image01Icon,
  Mail01Icon,
  NewTwitterIcon,
  Pdf01Icon,
} from "@hugeicons/core-free-icons";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Icon, type IconData } from "@/components/icon";
import { Markdown } from "@/components/markdown";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { openExternal } from "@/lib/native";
import { useRunner, type FileMeta } from "@/lib/runner";
import { cn } from "@/lib/utils";

export const fileIcon: Record<FileMeta["kind"], IconData> = {
  pdf: Pdf01Icon,
  image: Image01Icon,
  email: Mail01Icon,
  post: NewTwitterIcon,
  form: BrowserIcon,
  doc: File01Icon,
};

const kindLabel: Record<FileMeta["kind"], string> = { pdf: "PDF", image: "Image", email: "Email", post: "Post", form: "Web form", doc: "Document" };

function size(n: number) {
  return n < 1024 ? `${n} B` : n < 1024 * 1024 ? `${Math.round(n / 1024)} KB` : `${(n / 1024 / 1024).toFixed(1)} MB`;
}

export function when(iso: string) {
  return new Date(iso).toLocaleDateString(undefined, { day: "numeric", month: "short" });
}

export function FileRow({ file, onOpen }: { file: FileMeta; onOpen: () => void }) {
  return (
    <button type="button" onClick={onOpen} className="flex w-full items-center gap-3 rounded-lg px-2 py-2 text-left transition-colors hover:bg-accent">
      <span className="inline-flex size-8 flex-none items-center justify-center rounded-lg bg-secondary text-muted-foreground">
        <Icon icon={fileIcon[file.kind]} />
      </span>
      <span className="min-w-0 flex-1 leading-tight">
        <span className="block truncate text-[13px]">{file.name}</span>
        <span className="block text-[11px] text-muted-foreground">
          {kindLabel[file.kind]} · {size(file.size)} · {when(file.createdAt)}
        </span>
      </span>
    </button>
  );
}

/** Shows the real file: PDFs and images inline, text and drafts as a document. */
export function FilePreview({ fileId, onClose }: { fileId: string | null; onClose: () => void }) {
  const { api } = useRunner();
  const [file, setFile] = useState<(FileMeta & { text: string }) | null>(null);

  useEffect(() => {
    setFile(null);
    if (fileId && api) void api.file(fileId).then(setFile).catch(() => toast.error("Couldn't open the file"));
  }, [fileId, api]);

  return (
    <Dialog open={!!fileId} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="flex max-h-[88svh] flex-col gap-0 overflow-hidden p-0 sm:max-w-[720px]">
        <div className="flex items-center gap-3 px-6 pt-5 pb-3 pr-12">
          <span className="inline-flex size-9 flex-none items-center justify-center rounded-xl bg-secondary text-foreground">
            <Icon icon={file ? fileIcon[file.kind] : File01Icon} className="size-[18px]" />
          </span>
          <div className="min-w-0 flex-1 leading-tight">
            <DialogTitle className="truncate text-[14px] font-medium">{file?.name ?? "Loading…"}</DialogTitle>
            <DialogDescription className="text-xs">{file ? `${file.origin === "reco" ? "Made by Reco" : "Added by you"} · ${when(file.createdAt)}` : " "}</DialogDescription>
          </div>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto">
          {file && api && file.kind === "pdf" && file.origin === "you" ? (
            <iframe title={file.name} src={api.rawUrl(file.id)} className="h-[70svh] w-full border-0 bg-background" />
          ) : file && api && file.kind === "image" ? (
            <div className="px-6 pb-4">
              <img src={api.rawUrl(file.id)} alt={file.name} className="mx-auto max-h-[64svh] rounded-xl object-contain" />
            </div>
          ) : file ? (
            <div className={cn("px-6 py-4", file.origin === "reco" ? "" : "selectable text-[14px] leading-[1.7] whitespace-pre-wrap")}>
              {file.origin === "reco" ? <Markdown>{file.text}</Markdown> : file.text}
            </div>
          ) : (
            <div className="h-40" />
          )}
        </div>

        {file && (
          <div className="flex justify-end gap-1 px-6 pt-2 pb-5">
            {file.text && file.kind !== "image" && (
              <Button
                variant="ghost"
                onClick={() => {
                  void navigator.clipboard?.writeText(file.text);
                  toast("Copied");
                }}
              >
                <Icon icon={Copy01Icon} className="size-3.5" />
                Copy
              </Button>
            )}
            {api && (
              <Button variant="outline" onClick={() => void openExternal(api.rawUrl(file.id))}>
                <Icon icon={Download01Icon} className="size-3.5" />
                Open
              </Button>
            )}
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
