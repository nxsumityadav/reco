import {
  ArrowDown01Icon,
  Delete02Icon,
  File01Icon,
  PauseIcon,
  PencilEdit02Icon,
  PlayIcon,
  SidebarRightIcon,
  Tick02Icon,
} from "@hugeicons/core-free-icons";
import { useEffect, useRef, useState } from "react";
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
            {data.thread.map((row, i) => (
              <div key={row.id} className="arrive" style={{ animationDelay: `${Math.min(i, 10) * 40}ms` }}>
                <ThreadItem
                  caseId={c.id}
                  row={row}
                  prev={data.thread[i - 1]}
                  files={data.files}
                  version={version}
                  onPreview={setPreview}
                  onSource={openSource}
                  onBrowser={() => setBrowserFull(true)}
                />
              </div>
            ))}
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
        <div className="flex gap-3">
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

/** Agent prose with [n] citations. Hovering a citation shows the source and highlights the claim it backs. */
function CitedText({ text, sources, onOpen }: { text: string; sources: Source[]; onOpen: (s: Source) => void }) {
  const [active, setActive] = useState<number | null>(null);
  const parts = text.split(/(\[\d+\])/);
  const nodes: React.ReactNode[] = [];
  for (let i = 0; i < parts.length; i++) {
    const part = parts[i];
    if (/^\[\d+\]$/.test(part)) continue;
    const next = parts[i + 1]?.match(/^\[(\d+)\]$/)?.[1];
    const num = next ? Number(next) : null;
    const cut = num ? Math.max(part.lastIndexOf(". "), part.lastIndexOf(", ")) : -1;
    const lead = cut > 0 ? part.slice(0, cut + 2) : num ? "" : part;
    const claim = num ? (cut > 0 ? part.slice(cut + 2) : part) : "";
    nodes.push(<span key={`t${i}`}>{lead}</span>);
    if (num) {
      nodes.push(
        <span key={`c${i}`} className={cn("rounded-[4px] transition-[background-color] duration-200", active === num && "bg-primary/14")}>
          {claim}
        </span>,
      );
      const src = sources[num - 1];
      nodes.push(<Citation key={`n${i}`} n={num} source={src} onHover={(on) => setActive(on ? num : null)} onOpen={() => src && onOpen(src)} />);
    }
  }
  return <p className="selectable font-serif text-[16px] leading-[1.65] whitespace-pre-wrap">{nodes}</p>;
}

function Citation({ n, source, onHover, onOpen }: { n: number; source?: Source; onHover: (on: boolean) => void; onOpen: () => void }) {
  const marker = (
    <button
      type="button"
      onClick={onOpen}
      className="mx-0.5 inline-flex size-[17px] -translate-y-[2px] items-center justify-center rounded-[5px] bg-secondary align-middle font-sans text-[10px] font-semibold text-muted-foreground transition-colors hover:bg-primary hover:text-primary-foreground data-[state=open]:bg-primary data-[state=open]:text-primary-foreground"
      aria-label={`Source ${n}${source ? `: ${source.title}` : ""}`}
    >
      {n}
    </button>
  );
  if (!source) return marker;
  return (
    <HoverCard openDelay={120} closeDelay={80} onOpenChange={onHover}>
      <HoverCardTrigger asChild>{marker}</HoverCardTrigger>
      <HoverCardContent side="top" align="start" className="w-80 font-sans">
        <div className="flex items-center gap-2">
          <span className="inline-flex size-5 items-center justify-center rounded-[5px] bg-secondary text-[10px] font-semibold tabular-nums">{n}</span>
          <span className="min-w-0 flex-1 truncate text-[13px] font-medium">{source.title}</span>
        </div>
        {source.url && <div className="mt-0.5 truncate pl-7 text-[11px] text-muted-foreground">{source.url}</div>}
        {source.excerpt && <p className="mt-2.5 text-[13px] leading-relaxed text-muted-foreground">{source.excerpt}</p>}
        <button type="button" onClick={onOpen} className="mt-3 text-[12px] font-medium text-primary hover:underline">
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
