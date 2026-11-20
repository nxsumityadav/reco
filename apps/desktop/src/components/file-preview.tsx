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
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { toast } from "sonner";
import { Icon, type IconData } from "@/components/icon";
import { Markdown } from "@/components/markdown";
import { Button } from "@/components/ui/button";
import { FileTypeIcon } from "@/components/file-type-icon";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { errorText, exportDocx, exportMarkdown, exportPdf, isTauri, openExternal, revealFile } from "@/lib/native";
import { useRunner, type FileMeta } from "@/lib/runner";

export const fileIcon: Record<FileMeta["kind"], IconData> = {
  pdf: Pdf01Icon,
  image: Image01Icon,
  email: Mail01Icon,
  post: NewTwitterIcon,
  form: BrowserIcon,
  doc: File01Icon,
};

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
          {when(file.createdAt)}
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
  const article = useRef<HTMLElement>(null);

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
            {file ? when(file.createdAt) : " "}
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
        {api && file && (file.origin === "reco" && file.text && isTauri ? (
          <DownloadMenu name={file.name} text={file.text} article={article} />
        ) : (
          <Button variant="ghost" size="icon-sm" className="text-muted-foreground" aria-label="Open in its app" onClick={() => void openExternal(api.rawUrl(file.id))}>
            <Icon icon={Download01Icon} />
          </Button>
        ))}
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
          <article ref={article} className="min-h-full rounded-card bg-card px-7 py-7 shadow-[0_0_0_1px_var(--border)] sm:px-9">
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

/** A Word file from the rendered document: plain HTML with a little styling textutil understands. */
function wordHtml(title: string, body: string) {
  const esc = title.replace(/[<&>]/g, (c) => ({ "<": "&lt;", "&": "&amp;", ">": "&gt;" })[c]!);
  return `<!doctype html><html><head><meta charset="utf-8"><title>${esc}</title><style>
body{font-family:Georgia,serif;font-size:12pt;line-height:1.5;color:#1d1b18}
h1,h2,h3,h4{font-family:Helvetica,Arial,sans-serif}
table{border-collapse:collapse}th,td{border:1px solid #ccc;padding:4pt 6pt;text-align:left;vertical-align:top}
th{background:#f2f1ee}code,pre{font-family:Menlo,monospace;font-size:10pt}blockquote{color:#555;margin-left:12pt}
</style></head><body>${body}</body></html>`;
}

/** "Download as": PDF, Word or Markdown, saved to Downloads. */
function DownloadMenu({ name, text, article }: { name: string; text: string; article: React.RefObject<HTMLElement | null> }) {
  const [printing, setPrinting] = useState(false);
  const [busy, setBusy] = useState(false);
  const base = name.replace(/\.(md|txt)$/i, "");

  const done = (path: string) =>
    toast("Saved to Downloads", {
      description: path.split("/").pop(),
      action: { label: "Show", onClick: () => void revealFile(path) },
    });

  const run = async (kind: "pdf" | "docx" | "md") => {
    if (busy) return;
    setBusy(true);
    try {
      if (kind === "md") done(await exportMarkdown(base, text));
      else if (kind === "docx") done(await exportDocx(base, wordHtml(base, article.current?.innerHTML ?? "")));
      else {
        // Mount the document for print, let it lay out, then print it to a file.
        setPrinting(true);
        await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
        await document.fonts.ready;
        done(await exportPdf(base));
      }
    } catch (e) {
      toast.error(errorText(e));
    } finally {
      setPrinting(false);
      setBusy(false);
    }
  };

  const root = document.getElementById("print-root");
  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="ghost" size="icon-sm" className="text-muted-foreground" aria-label="Download" disabled={busy}>
            <Icon icon={Download01Icon} />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-52">
          <DropdownMenuLabel className="text-[12px] font-medium text-muted-foreground">Download as</DropdownMenuLabel>
          <DropdownMenuItem onSelect={() => void run("pdf")}>
            <FileTypeIcon kind="pdf" className="h-[18px] w-[14px]" />
            PDF
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={() => void run("docx")}>
            <FileTypeIcon kind="doc" className="h-[18px] w-[14px]" />
            Word document
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={() => void run("md")}>
            <FileTypeIcon name="notes.txt" className="h-[18px] w-[14px]" />
            Markdown
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      {printing &&
        root &&
        createPortal(
          <article className="px-1 font-serif">
            <Markdown className="text-[13.5px]">{text}</Markdown>
          </article>,
          root,
        )}
    </>
  );
}
