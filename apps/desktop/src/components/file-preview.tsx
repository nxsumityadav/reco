import {
  BrowserIcon,
  Cancel01Icon,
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
import { FileTypeIcon } from "@/components/file-type-icon";
import { openExternal } from "@/lib/native";
import { useRunner, type FileMeta } from "@/lib/runner";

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
      <span className="inline-flex size-8 flex-none items-center justify-center">
        <FileTypeIcon kind={file.kind} className="h-7 w-[21px]" />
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

/**
 * The file viewer: a side panel next to the conversation, like Claude's artifacts. PDFs and images
 * show as themselves; Reco's drafts read like a document.
 */
export function FileViewer({ fileId, onClose }: { fileId: string; onClose: () => void }) {
  const { api } = useRunner();
  const [file, setFile] = useState<(FileMeta & { text: string }) | null>(null);
  const [gone, setGone] = useState(false);

  useEffect(() => {
    setFile(null);
    setGone(false);
    if (api) void api.file(fileId).then(setFile).catch(() => setGone(true));
  }, [fileId, api]);

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex h-14 flex-none items-center gap-3 pr-2 pl-4">
        <FileTypeIcon kind={file?.kind} name={file?.name} className="h-7 w-[21px]" />
        <div className="min-w-0 flex-1 leading-tight">
          <div className="truncate text-[13px] font-medium">{file?.name ?? (gone ? "File not found" : "Loading…")}</div>
          <div className="truncate text-[11px] text-muted-foreground">
            {file ? `${kindLabel[file.kind]} · ${file.origin === "reco" ? "Made by Reco" : "Added by you"} · ${when(file.createdAt)}` : " "}
          </div>
        </div>
        {file?.text && file.kind !== "image" && (
          <Button
            variant="ghost"
            size="icon-sm"
            className="text-muted-foreground"
            aria-label="Copy"
            onClick={() => {
              void navigator.clipboard?.writeText(file.text);
              toast("Copied");
            }}
          >
            <Icon icon={Copy01Icon} />
          </Button>
        )}
        {api && file && (
          <Button variant="ghost" size="icon-sm" className="text-muted-foreground" aria-label="Open in its app" onClick={() => void openExternal(api.rawUrl(file.id))}>
            <Icon icon={Download01Icon} />
          </Button>
        )}
        <Button variant="ghost" size="icon-sm" className="text-muted-foreground" aria-label="Close" onClick={onClose}>
          <Icon icon={Cancel01Icon} />
        </Button>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto px-3 pb-3">
        {gone ? (
          <div className="flex h-full flex-col items-center justify-center gap-1 rounded-card bg-card/60 p-8 text-center">
            <div className="text-[14px] font-medium">This file isn't on this Mac any more</div>
            <div className="text-[13px] text-muted-foreground">It may have been deleted with its case. Ask Reco to make it again.</div>
          </div>
        ) : !file ? (
          <div className="h-full animate-pulse rounded-card bg-card/60" />
        ) : api && file.kind === "pdf" && file.origin === "you" ? (
          <iframe title={file.name} src={api.rawUrl(file.id)} className="h-full min-h-[70svh] w-full rounded-card border-0 bg-white" />
        ) : api && file.kind === "image" ? (
          <div className="flex h-full items-start justify-center rounded-card bg-card p-4">
            <img src={api.rawUrl(file.id)} alt={file.name} className="max-h-full rounded-xl object-contain" />
          </div>
        ) : (
          <article className="min-h-full rounded-card bg-card px-7 py-7 shadow-[0_0_0_1px_var(--border)] sm:px-9">
            {file.origin === "reco" ? (
              <Markdown className="text-[14.5px]">{file.text}</Markdown>
            ) : (
              <div className="selectable text-[14px] leading-[1.7] whitespace-pre-wrap">{file.text}</div>
            )}
          </article>
        )}
      </div>
    </div>
  );
}
