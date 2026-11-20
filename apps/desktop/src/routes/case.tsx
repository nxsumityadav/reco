import {
  ArrowDown01Icon,
  ArrowLeft01Icon,
  ArrowRight01Icon,
  Copy01Icon,
  Delete02Icon,
  File01Icon,
  PauseIcon,
  PencilEdit02Icon,
  PlayIcon,
  SidebarRightIcon,
  Tick02Icon,
} from "@hugeicons/core-free-icons";
import { useEffect, useMemo, useRef, useState } from "react";
import ReactMarkdown from "react-markdown";
import { Navigate, useParams } from "react-router";
import { toast } from "sonner";
import { ActionCard } from "@/components/action-card";
import { RenameInput, useCaseActions } from "@/components/case-actions";
import { Composer } from "@/components/composer";
import { FilePreview, FileRow, fileIcon, when } from "@/components/file-preview";
import { Icon } from "@/components/icon";
import { BrandLogo, KindTile, Logo, StatusLabel } from "@/components/reco";
import { Segmented } from "@/components/segmented";
import { ArtifactCard, BrowserCard, BrowserDocked, BrowserFull, HandoffCard, QuestionCard, ToolsBlock } from "@/components/thread-blocks";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { HoverCard, HoverCardContent, HoverCardTrigger } from "@/components/ui/hover-card";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { errorText, openExternal } from "@/lib/native";
import { useCase, useRunner, type CaseRow, type FileMeta, type Row, type Source } from "@/lib/runner";
import { useMedia } from "@/lib/use-media";
import { cn } from "@/lib/utils";

const STAGES = ["Brand support", "Grievance officer", "Public post", "Consumer helpline", "e-Daakhil"];
type RailTab = "details" | "files" | "browser";

export function CaseRoute() {
  const { id } = useParams();
  const { api, caseVersion } = useRunner();
  const { data, missing } = useCase(id);
  const wide = useMedia("(min-width: 1100px)");
  const [railOpen, setRailOpen] = useState<boolean | null>(null);
  const [tab, setTab] = useState<RailTab>("details");
  const [preview, setPreview] = useState<string | null>(null);
  const [browserFull, setBrowserFull] = useState(false);
  const actions = useCaseActions();
  const [dropping, setDropping] = useState(false);

  // A browser that starts mid-run opens full size the first time.
  const browserRow = data?.thread.findLast((r): r is Extract<Row, { type: "browser" }> => r.type === "browser");
  const version = id ? caseVersion[id] ?? 0 : 0;
  useEffect(() => setBrowserFull(false), [id]);

  // When Reco starts a browser during this visit, show it full size; minimizing docks it.
  const seenBrowser = useRef<string | null | undefined>(undefined);
  useEffect(() => {
    if (!data) return;
    const latest = browserRow?.id ?? null;
    if (seenBrowser.current === undefined) seenBrowser.current = latest; // what was already there on open
    else if (latest && latest !== seenBrowser.current) {
      seenBrowser.current = latest;
      setBrowserFull(true);
    }
  }, [data, browserRow?.id]);
  useEffect(() => {
    seenBrowser.current = undefined;
  }, [id]);

  if (missing) return <Navigate to="/" replace />;
  if (!data || !id) return <div className="flex-1" />;
  const c = data.case;
  const open = railOpen ?? wide;
  const show = (t: RailTab) => {
    if (open && tab === t) setRailOpen(false);
    else {
      setTab(t);
      setRailOpen(true);
    }
  };
  const fileByName = (name: string) => data.files.find((f) => f.name.toLowerCase() === name.toLowerCase() || f.name.toLowerCase().startsWith(name.toLowerCase().slice(0, 14)));
  const openSource = (s: Source) => {
    const f = fileByName(s.title);
    if (f) setPreview(f.id);
    else if (s.url) void openExternal(s.url);
  };
  const pending = data.thread.filter((r) => (r.type === "approval" || r.type === "question" || r.type === "handoff") && r.status === "pending");
  const lastTools = data.thread.findLast((r) => r.type === "tools") as Extract<Row, { type: "tools" }> | undefined;
  const showWorking = c.running && !lastTools?.steps.some((s) => s.running);

  return (
    <div className="flex min-h-0 flex-1">
      <section
        className="relative flex min-w-0 flex-1 flex-col"
        onDragEnter={(e) => e.dataTransfer.types.includes("Files") && setDropping(true)}
        onDragOver={(e) => e.dataTransfer.types.includes("Files") && e.preventDefault()}
        onDragLeave={(e) => !e.currentTarget.contains(e.relatedTarget as Node) && setDropping(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDropping(false);
          const list = Array.from(e.dataTransfer.files);
          if (list.length) window.dispatchEvent(new CustomEvent("reco:attach", { detail: list }));
        }}
      >
        {dropping && (
          <div className="pointer-events-none absolute inset-3 z-20 flex items-center justify-center rounded-3xl border-2 border-dashed border-primary bg-background/70 backdrop-blur-sm animate-in fade-in">
            <div className="text-center">
              <div className="text-[15px] font-medium">Drop to attach</div>
              <div className="mt-1 text-[13px] text-muted-foreground">Invoices, photos, PDFs</div>
            </div>
          </div>
        )}
        <header className="flex h-12 flex-none items-center gap-2 pr-3 pl-4 group-data-[sidebar=closed]/main:pl-14">
          {actions.renaming === c.id ? (
            <div className="flex min-w-0 flex-1 items-center gap-2">
              <BrandLogo name={c.brand || c.title} />
              <RenameInput initial={c.title} onDone={(v) => void actions.finishRename(c, v)} onCancel={actions.cancelRename} className="max-w-[360px] text-[14px]" />
            </div>
          ) : (
            <CaseMenu c={c} actions={actions} />
          )}
          <div className="ml-auto flex items-center gap-0.5">
            <span className="mr-2 hidden sm:inline">
              <StatusLabel status={c.paused ? "waiting" : c.status} brand={c.paused ? undefined : c.brand} />
            </span>
            <Button variant="ghost" size="sm" className={cn("text-muted-foreground", open && tab === "files" && "bg-muted text-foreground")} onClick={() => show("files")}>
              <Icon icon={File01Icon} className="size-3.5" />
              {data.files.length}
            </Button>
            <Button variant="ghost" size="icon-sm" className={cn("text-muted-foreground", open && tab !== "files" && "bg-muted text-foreground")} onClick={() => show("details")} aria-label="Case details">
              <Icon icon={SidebarRightIcon} />
            </Button>
          </div>
        </header>

        <div className="min-h-0 flex-1 overflow-y-auto">
          <div className="mx-auto flex max-w-[720px] flex-col gap-5 px-5 pt-6 pb-44 sm:px-6">
            {groupQuestions(data.thread).map((item, i) =>
              Array.isArray(item) ? (
                <div
                  key={item[0].id}
                  className="arrive"
                  style={{ animationDelay: `${Math.min(i, 10) * 40}ms` }}
                  data-pending={item.some((q) => q.status === "pending") || undefined}
                >
                  <QuestionCarousel caseId={c.id} rows={item} />
                </div>
              ) : (
              <div key={item.id} className="arrive" style={{ animationDelay: `${Math.min(i, 10) * 40}ms` }}>
                <ThreadItem
                  caseId={c.id}
                  row={item}
                  prev={data.thread[data.thread.indexOf(item) - 1]}
                  files={data.files}
                  version={version}
                  onPreview={setPreview}
                  onSource={openSource}
                  onBrowser={() => setBrowserFull(true)}
                />
              </div>
              ),
            )}
            {showWorking && (
              <div className="arrive flex items-center gap-3 pl-0.5 text-[13px]">
                <Logo className="size-6 animate-pulse" />
                <span className="bg-gradient-to-r from-muted-foreground via-foreground to-muted-foreground bg-[length:200%_100%] bg-clip-text text-transparent [animation:reco-shimmer_2s_linear_infinite]">
                  Reco is working
                </span>
              </div>
            )}
          </div>
        </div>

        <div className="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-background via-background/70 to-transparent px-5 pt-10 pb-5 sm:px-6">
          <div className="pointer-events-auto mx-auto max-w-[720px]">
            {pending.length > 0 && (
              <button
                type="button"
                onClick={() => document.querySelector("[data-pending]")?.scrollIntoView({ behavior: "smooth", block: "center" })}
                className="glass mx-auto mb-2 flex w-fit items-center gap-2 rounded-full py-1.5 pr-2 pl-3 text-[13px] animate-in fade-in slide-in-from-bottom-1"
              >
                <span className="size-1.5 rounded-full bg-primary" />
                <span className="font-medium">{pending[0].type === "question" ? "Reco has a question" : pending[0].type === "handoff" ? "Your turn in the browser" : (pending[0] as Extract<Row, { type: "approval" }>).title}</span>
                <span className="rounded-full bg-primary px-2 py-0.5 text-[12px] font-medium text-primary-foreground">Review</span>
              </button>
            )}
            <Composer
              minRows={1}
              model={c.model}
              onModel={(m) => api?.patchCase(c.id, { model: m }).catch((e) => toast.error(errorText(e)))}
              disabled={!api}
              placeholder={c.running ? "Reco is working. Your message will be read next" : "Message Reco"}
              onSubmit={async (text, files) => {
                if (!api) return;
                try {
                  const up = files.length ? await api.upload(files, c.id) : [];
                  const r = await api.message(c.id, text, up.map((f) => f.id));
                  if (r.queued) toast("Queued", { description: "Reco will read it as soon as this step finishes." });
                } catch (e) {
                  toast.error(errorText(e));
                }
              }}
            />
          </div>
        </div>
      </section>

      <aside className={cn("flex flex-none flex-col overflow-hidden bg-sidebar transition-[width] duration-200 ease-out", open ? "w-[300px]" : "w-0")} aria-hidden={!open}>
        <div className="flex min-h-0 w-[300px] flex-1 flex-col">
          <Rail c={c} files={data.files} tab={tab} setTab={setTab} hasBrowser={!!browserRow} version={version} site={browserRow?.site ?? ""} onPreview={setPreview} onExpandBrowser={() => setBrowserFull(true)} />
        </div>
      </aside>

      <FilePreview fileId={preview} onClose={() => setPreview(null)} />
      {browserRow && (
        <BrowserFull
          caseId={c.id}
          open={browserFull}
          version={version}
          site={browserRow.site}
          onClose={() => setBrowserFull(false)}
          onDock={() => {
            setBrowserFull(false);
            setTab("browser");
            setRailOpen(true);
          }}
        />
      )}
      {actions.deleteDialog}
    </div>
  );
}

function CaseMenu({ c, actions }: { c: CaseRow; actions: ReturnType<typeof useCaseActions> }) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button type="button" className="-ml-1.5 flex min-w-0 items-center gap-2 rounded-lg px-1.5 py-1 transition-colors hover:bg-muted aria-expanded:bg-muted">
          <BrandLogo name={c.brand || c.title} />
          <span className="min-w-0 truncate text-[14px] font-medium">{c.title}</span>
          <Icon icon={ArrowDown01Icon} className="size-3.5 text-muted-foreground" />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-56">
        <DropdownMenuItem onSelect={() => actions.startRename(c.id)}>
          <Icon icon={PencilEdit02Icon} />
          Rename
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={() => void actions.togglePause(c)}>
          <Icon icon={c.paused ? PlayIcon : PauseIcon} />
          {c.paused ? "Resume this case" : "Pause this case"}
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={() => void actions.toggleResolved(c)}>
          <Icon icon={Tick02Icon} />
          {c.status === "resolved" ? "Reopen" : "Mark as resolved"}
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem variant="destructive" onSelect={() => actions.askDelete(c)}>
          <Icon icon={Delete02Icon} />
          Delete case
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function ThreadItem({
  caseId,
  row,
  files,
  version,
  onPreview,
  onSource,
  onBrowser,
}: {
  caseId: string;
  row: Row;
  prev?: Row;
  files: FileMeta[];
  version: number;
  onPreview: (id: string) => void;
  onSource: (s: Source) => void;
  onBrowser: () => void;
}) {
  switch (row.type) {
    case "user":
      return (
        <div className="flex flex-col items-end gap-1.5">
          {!!row.fileIds?.length && (
            <div className="flex flex-wrap justify-end gap-1.5">
              {row.fileIds.map((fid) => {
                const f = files.find((x) => x.id === fid);
                return f ? (
                  <button key={fid} type="button" onClick={() => onPreview(fid)} className="inline-flex items-center gap-1.5 rounded-lg bg-secondary px-2.5 py-1 text-[12px] hover:bg-accent">
                    <Icon icon={fileIcon[f.kind]} className="size-3.5 text-muted-foreground" />
                    {f.name}
                  </button>
                ) : null;
              })}
            </div>
          )}
          <div className="selectable max-w-[85%] rounded-2xl bg-secondary px-4 py-2.5 text-[15px] leading-relaxed whitespace-pre-wrap text-secondary-foreground">{row.text}</div>
        </div>
      );
    case "agent":
      return (
        <div className="group/msg flex gap-3">
          <Logo className="mt-1 size-6" />
          <div className="min-w-0 flex-1">
            <CitedText text={row.text} sources={row.sources ?? []} onOpen={onSource} />
            {!!row.sources?.length && (
              <div className="mt-3 flex flex-wrap gap-1.5">
                {row.sources.map((s, i) => (
                  <button
                    key={`${s.title}-${i}`}
                    type="button"
                    onClick={() => onSource(s)}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-secondary/70 py-1 pr-2.5 pl-1 text-[12px] text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
                  >
                    <span className="inline-flex size-4 items-center justify-center rounded-[4px] bg-background text-[10px] font-semibold tabular-nums">{i + 1}</span>
                    <span className="max-w-[220px] truncate">{s.title}</span>
                  </button>
                ))}
              </div>
            )}
            <MessageFooter text={row.text} sources={row.sources} at={row.at} />
          </div>
        </div>
      );
    case "tools":
      return <ToolsBlock row={row} />;
    case "question":
      return (
        <div data-pending={row.status === "pending" || undefined}>
          <QuestionCard caseId={caseId} row={row} />
        </div>
      );
    case "approval":
      return (
        <div className="sm:pl-9" data-pending={row.status === "pending" || undefined}>
          <ActionCard caseId={caseId} row={row} />
        </div>
      );
    case "artifact":
      return <ArtifactCard row={row} onOpen={() => onPreview(row.fileId)} />;
    case "browser":
      return <BrowserCard caseId={caseId} row={row} version={version} onOpen={onBrowser} />;
    case "handoff":
      return (
        <div data-pending={row.status === "pending" || undefined}>
          <HandoffCard caseId={caseId} row={row} />
        </div>
      );
    case "notice":
      return (
        <div className={cn("pl-9 text-[13px]", row.tone === "error" ? "text-destructive" : "text-muted-foreground")}>{row.text}</div>
      );
  }
}

type QuestionRow = Extract<Row, { type: "question" }>;

/** Back-to-back questions become one carousel; everything else stays as it is. */
function groupQuestions(thread: Row[]): (Row | QuestionRow[])[] {
  const out: (Row | QuestionRow[])[] = [];
  for (const row of thread) {
    const last = out[out.length - 1];
    if (row.type === "question" && Array.isArray(last)) last.push(row);
    else if (row.type === "question" && last && !Array.isArray(last) && last.type === "question") out[out.length - 1] = [last, row];
    else out.push(row);
  }
  return out;
}

/** Several questions at once: one at a time, with arrows and dots, moving on as each is answered. */
function QuestionCarousel({ caseId, rows }: { caseId: string; rows: QuestionRow[] }) {
  const firstOpen = () => {
    const i = rows.findIndex((r) => r.status === "pending");
    return i < 0 ? rows.length - 1 : i;
  };
  const [idx, setIdx] = useState(firstOpen);
  const [dir, setDir] = useState<1 | -1>(1);
  const statuses = rows.map((r) => r.status).join(",");
  // When one is answered, go to the next open question.
  useEffect(() => {
    const next = firstOpen();
    setDir(next >= idx ? 1 : -1);
    setIdx(next);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [statuses, rows.length]);
  const go = (i: number) => {
    if (i < 0 || i >= rows.length) return;
    setDir(i > idx ? 1 : -1);
    setIdx(i);
  };
  const row = rows[Math.min(idx, rows.length - 1)];
  const answered = rows.filter((r) => r.status === "answered").length;

  return (
    <div
      tabIndex={-1}
      onKeyDown={(e) => {
        if ((e.target as HTMLElement).tagName === "INPUT") return;
        if (e.key === "ArrowRight") go(idx + 1);
        if (e.key === "ArrowLeft") go(idx - 1);
      }}
      className="outline-none"
    >
      <div className="mb-3 flex items-center gap-3 pl-9">
        <span className="text-[12px] font-medium text-muted-foreground tabular-nums">
          Question {idx + 1} of {rows.length}
          {answered > 0 && answered < rows.length && <span className="font-normal"> · {answered} answered</span>}
        </span>
        <div className="flex items-center gap-1.5" role="tablist" aria-label="Questions">
          {rows.map((r, i) => (
            <button
              key={r.id}
              type="button"
              role="tab"
              aria-selected={i === idx}
              aria-label={`Question ${i + 1}`}
              onClick={() => go(i)}
              className={cn(
                "h-1.5 rounded-full transition-all duration-300",
                i === idx ? "w-4 bg-foreground/70" : r.status === "answered" ? "w-1.5 bg-primary/70" : "w-1.5 bg-foreground/20 hover:bg-foreground/40",
              )}
            />
          ))}
        </div>
        <div className="ml-auto flex items-center gap-0.5">
          <Button variant="ghost" size="icon-sm" className="text-muted-foreground" disabled={idx === 0} onClick={() => go(idx - 1)} aria-label="Previous question">
            <Icon icon={ArrowLeft01Icon} />
          </Button>
          <Button variant="ghost" size="icon-sm" className="text-muted-foreground" disabled={idx === rows.length - 1} onClick={() => go(idx + 1)} aria-label="Next question">
            <Icon icon={ArrowRight01Icon} />
          </Button>
        </div>
      </div>
      <div key={row.id} className={cn("animate-in fade-in duration-300", dir > 0 ? "slide-in-from-right-4" : "slide-in-from-left-4")}>
        <QuestionCard caseId={caseId} row={row} />
      </div>
    </div>
  );
}

/**
 * Agent replies: real markdown (bold, lists, headings) with [n] citations. Hovering a citation
 * shows the source and highlights the claim it backs.
 */
function CitedText({ text, sources, onOpen }: { text: string; sources: Source[]; onOpen: (s: Source) => void }) {
  const [active, setActive] = useState<number | null>(null);
  const md = useMemo(() => withCitationLinks(text), [text]);
  return (
    <div className="selectable font-serif text-[16px] leading-[1.65] [&>*:first-child]:mt-0 [&>*:last-child]:mb-0">
      <ReactMarkdown
        skipHtml
        components={{
          p: ({ children }) => <p className="my-3">{children}</p>,
          h1: ({ children }) => <div className="mt-5 mb-2 text-[20px] font-semibold">{children}</div>,
          h2: ({ children }) => <div className="mt-5 mb-2 text-[18px] font-semibold">{children}</div>,
          h3: ({ children }) => <div className="mt-4 mb-1.5 text-[16px] font-semibold">{children}</div>,
          ul: ({ children }) => <ul className="my-3 grid gap-1.5">{children}</ul>,
          ol: ({ children }) => <ol className="my-3 grid list-decimal gap-1.5 pl-6 marker:font-sans marker:text-[14px] marker:text-muted-foreground">{children}</ol>,
          li: ({ children, node }) =>
            (node?.position && text.slice(node.position.start.offset ?? 0).match(/^\s*\d+[.)]/)) ? (
              <li className="pl-1">{children}</li>
            ) : (
              <li className="relative pl-5 before:absolute before:top-[0.72em] before:left-1 before:size-1.5 before:rounded-full before:bg-muted-foreground/45">{children}</li>
            ),
          strong: ({ children }) => <strong className="font-semibold">{children}</strong>,
          em: ({ children }) => <em className="italic">{children}</em>,
          code: ({ children }) => <span className="rounded bg-secondary px-1 py-0.5 font-sans text-[0.88em]">{children}</span>,
          blockquote: ({ children }) => <blockquote className="my-3 border-l-2 border-border pl-4 text-muted-foreground">{children}</blockquote>,
          hr: () => <div className="my-4" />,
          a: ({ href, children }) => {
            const cite = href?.match(/^#cite-(\d+)$/);
            if (cite) {
              const n = Number(cite[1]);
              const src = sources[n - 1];
              return <Citation n={n} source={src} onHover={(on) => setActive(on ? n : null)} onOpen={() => src && onOpen(src)} />;
            }
            const claim = href?.match(/^#claim-(\d+)$/);
            if (claim) {
              const n = Number(claim[1]);
              return <span className={cn("rounded-[4px] transition-[background-color] duration-200", active === n && "bg-primary/14")}>{children}</span>;
            }
            // Links in replies are shown, not followed: brands' links can be phishing.
            return <span className="font-medium text-primary">{children}</span>;
          },
        }}
      >
        {md}
      </ReactMarkdown>
    </div>
  );
}

/**
 * Turn "...the claim [1]" into markdown links the renderer can style: the claim (back to the
 * last ". " or ", " on the same line) and the citation marker. Claims with markdown syntax inside
 * are left as they are so formatting never breaks.
 */
function withCitationLinks(text: string) {
  return text
    .split("\n")
    .map((line) => {
      let out = "";
      let rest = line;
      for (;;) {
        const m = rest.match(/\[(\d+)\]/);
        if (!m || m.index === undefined) return out + rest;
        const before = rest.slice(0, m.index);
        const n = m[1];
        // The claim is the sentence the citation ends (or the text since the previous citation).
        const cut = Math.max(before.lastIndexOf(". "), before.lastIndexOf("! "), before.lastIndexOf("? "), before.lastIndexOf("; "));
        const lead = cut >= 0 ? before.slice(0, cut + 2) : before.match(/^\s*(?:[-*]|\d+[.)])\s+/)?.[0] ?? "";
        const claim = before.slice(lead.length).trimEnd();
        const plain = claim && !/[*_`\[\]]/.test(claim);
        out += plain ? `${lead}[${claim}](#claim-${n}) ` : before;
        out += `[${n}](#cite-${n})`;
        rest = rest.slice(m.index + m[0].length);
      }
    })
    .join("\n");
}

/** Under each reply, like Claude: Copy (with sources) and when it was written. Shows on hover. */
function MessageFooter({ text, sources, at }: { text: string; sources?: Source[]; at: string }) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    const list = sources?.length ? `\n\nSources:\n${sources.map((s, i) => `${i + 1}. ${s.title}${s.url ? ` (${s.url})` : ""}`).join("\n")}` : "";
    try {
      await navigator.clipboard.writeText(text + list);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      toast.error("Couldn't copy");
    }
  };
  return (
    <div className="mt-2 -ml-1.5 flex h-7 items-center gap-1 opacity-0 transition-opacity duration-150 group-hover/msg:opacity-100 focus-within:opacity-100">
      <Tooltip>
        <TooltipTrigger asChild>
          <button
            type="button"
            onClick={copy}
            aria-label="Copy"
            className="inline-flex size-7 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
          >
            <Icon icon={copied ? Tick02Icon : Copy01Icon} className="size-[15px]" strokeWidth={copied ? 2 : 1.6} />
          </button>
        </TooltipTrigger>
        <TooltipContent>{copied ? "Copied" : "Copy"}</TooltipContent>
      </Tooltip>
      <span className="text-[11px] text-muted-foreground/80">{new Date(at).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" })}</span>
    </div>
  );
}

function Citation({ n, source, onHover, onOpen }: { n: number; source?: Source; onHover: (on: boolean) => void; onOpen: () => void }) {
  // Opens on hover only and stays while the pointer is on the number or the card. Focus doesn't
  // open it, so clicking (which focuses the button) never leaves it stuck open.
  const [open, setOpen] = useState(false);
  const set = (o: boolean) => {
    setOpen(o);
    onHover(o);
  };
  const go = () => {
    set(false);
    onOpen();
  };
  const marker = (
    <button
      type="button"
      onClick={go}
      onFocus={(e) => e.preventDefault()}
      className={cn(
        "mx-0.5 inline-flex size-[17px] -translate-y-[2px] items-center justify-center rounded-[5px] bg-secondary align-middle font-sans text-[10px] font-semibold text-muted-foreground transition-colors hover:bg-primary hover:text-primary-foreground",
        open && "bg-primary text-primary-foreground",
      )}
      aria-label={`Source ${n}${source ? `: ${source.title}` : ""}`}
    >
      {n}
    </button>
  );
  if (!source) return marker;
  return (
    <HoverCard open={open} onOpenChange={set} openDelay={120} closeDelay={150}>
      <HoverCardTrigger asChild>{marker}</HoverCardTrigger>
      <HoverCardContent side="top" align="start" className="w-80 font-sans" onFocusOutside={(e) => e.preventDefault()}>
        <div className="flex items-center gap-2">
          <span className="inline-flex size-5 flex-none items-center justify-center rounded-[5px] bg-secondary text-[10px] font-semibold tabular-nums">{n}</span>
          <span className="min-w-0 flex-1 truncate text-[13px] font-medium" title={source.title}>
            {source.title}
          </span>
        </div>
        {source.url && <div className="mt-0.5 truncate pl-7 text-[11px] text-muted-foreground">{source.url}</div>}
        {source.excerpt && <p className="mt-2.5 text-[13px] leading-relaxed text-muted-foreground">“{source.excerpt}”</p>}
        <button type="button" onClick={go} className="mt-3 text-[12px] font-medium text-primary hover:underline">
          Open source
        </button>
      </HoverCardContent>
    </HoverCard>
  );
}

function Rail({
  c,
  files,
  tab,
  setTab,
  hasBrowser,
  version,
  site,
  onPreview,
  onExpandBrowser,
}: {
  c: CaseRow;
  files: FileMeta[];
  tab: RailTab;
  setTab: (t: RailTab) => void;
  hasBrowser: boolean;
  version: number;
  site: string;
  onPreview: (id: string) => void;
  onExpandBrowser: () => void;
}) {
  const yours = files.filter((f) => f.origin === "you");
  const made = files.filter((f) => f.origin === "reco");
  const nextCheck = c.nextCheckAt ? new Date(c.nextCheckAt).toLocaleString(undefined, { weekday: "short", hour: "numeric", minute: "2-digit" }) : "—";

  return (
    <>
      <div className="flex h-12 flex-none items-center px-3">
        <Segmented
          size="sm"
          value={tab}
          onChange={setTab}
          ariaLabel="Panel"
          options={[
            { value: "details", label: "Details" },
            { value: "files", label: <>Files <span className="text-muted-foreground tabular-nums">{files.length}</span></> },
            ...(hasBrowser ? [{ value: "browser" as const, label: "Browser" }] : []),
          ]}
        />
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto">
        {tab === "browser" && hasBrowser ? (
          <BrowserDocked caseId={c.id} version={version} site={site} onExpand={onExpandBrowser} />
        ) : tab === "details" ? (
          <div className="flex flex-col gap-6 px-4 pt-3 pb-6">
            <div className="flex flex-col items-start gap-3 rounded-[20px] bg-background p-3">
              {c.brand ? <BrandLogo name={c.brand} className="mt-1 ml-1 size-10 rounded-xl" /> : <KindTile kind={c.kind} className="mt-1 ml-1 size-10 rounded-xl" />}
              <div className="px-1 leading-tight">
                <div className="text-[15px] font-medium">{c.brand || "Brand not set yet"}</div>
                <div className="mt-0.5 text-[13px] text-muted-foreground">
                  {c.kind === "Other" ? "Case" : c.kind} · opened {when(c.createdAt)}
                </div>
              </div>
              <div className="mt-1 grid w-full grid-cols-2 gap-2">
                <Fact label="Amount" value={c.amount ?? "—"} />
                <Fact label="Next check" value={c.paused ? "Paused" : nextCheck} />
                <div className="col-span-2">
                  <Fact label="Order" value={c.orderRef ?? "—"} />
                </div>
              </div>
            </div>
            <div>
              <div className="mb-3 px-1 text-[12px] font-medium text-muted-foreground">Progress</div>
              <ol className="grid gap-1">
                {STAGES.map((s, i) => {
                  const done = i < c.stage || c.status === "resolved";
                  const current = i === c.stage && c.status !== "resolved";
                  return (
                    <li key={s} className={cn("flex items-center gap-3 rounded-lg px-2 py-1.5 text-[13px]", current && "bg-background font-medium")}>
                      <span
                        className={cn(
                          "inline-flex size-5 flex-none items-center justify-center rounded-full text-[10px] font-semibold tabular-nums",
                          done && "bg-success text-white",
                          current && "bg-primary text-primary-foreground",
                          !done && !current && "bg-sidebar-accent text-muted-foreground",
                        )}
                      >
                        {done ? <Icon icon={Tick02Icon} className="size-3" strokeWidth={3} /> : i + 1}
                      </span>
                      <span className={cn(!done && !current && "text-muted-foreground")}>{s}</span>
                    </li>
                  );
                })}
              </ol>
            </div>
          </div>
        ) : (
          <div className="flex flex-col gap-5 px-2 pt-2 pb-6">
            {made.length > 0 && (
              <div>
                <div className="px-3 pb-1 text-[12px] font-medium text-muted-foreground">Made by Reco</div>
                {made.map((f) => (
                  <FileRow key={f.id} file={f} onOpen={() => onPreview(f.id)} />
                ))}
              </div>
            )}
            {yours.length > 0 && (
              <div>
                <div className="px-3 pb-1 text-[12px] font-medium text-muted-foreground">From you</div>
                {yours.map((f) => (
                  <FileRow key={f.id} file={f} onOpen={() => onPreview(f.id)} />
                ))}
              </div>
            )}
            {files.length === 0 && <div className="px-2 py-8 text-center text-[13px] text-muted-foreground">No files yet. Attach invoices and photos from the message box.</div>}
          </div>
        )}
      </div>
    </>
  );
}

function Fact({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-[8px] bg-sidebar px-3 py-2">
      <div className="text-[11px] text-muted-foreground">{label}</div>
      <div className="selectable mt-0.5 truncate text-[13px] font-medium tabular-nums">{value}</div>
    </div>
  );
}
