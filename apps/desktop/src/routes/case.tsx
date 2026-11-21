import {
  UserIcon,
  ArrowDown01Icon,
  Copy01Icon,
  Delete02Icon,
  PauseIcon,
  PencilEdit02Icon,
  PlayIcon,
  SidebarRightIcon,
  Tick02Icon,
  ArrowUp01Icon,
} from "@hugeicons/core-free-icons";
import { createContext, useContext, useEffect, useMemo, useRef, useState } from "react";
import ReactMarkdown, { type Components } from "react-markdown";
import remarkGfm from "remark-gfm";
import { gfmBlocks } from "@/components/markdown";
import { Navigate, useParams } from "react-router";
import { toast } from "sonner";
import { ActionCard } from "@/components/action-card";
import { RenameInput, useCaseActions } from "@/components/case-actions";
import { Composer } from "@/components/composer";
import { FileRow, FileViewer, fileIcon, when } from "@/components/file-preview";
import type { BrowserMedia } from "@/components/thread-blocks";
import { Icon } from "@/components/icon";
import { BrandLogo, KindTile, Logo } from "@/components/reco";
import { Segmented } from "@/components/segmented";
import { ConnectCard } from "@/components/connect-card";
import { PlanChip, PlanPanel } from "@/components/plan-card";
import { SparkSpinner, shimmerText } from "@/components/spark-spinner";
import { StackCarousel } from "@/components/stack-carousel";
import { AgentsBlock, ArtifactCard, BrowserCard, BrowserDocked, BrowserFull, HandoffCard, QuestionCard, ToolsBlock } from "@/components/thread-blocks";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { HoverCard, HoverCardContent, HoverCardTrigger } from "@/components/ui/hover-card";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { errorText, openExternal } from "@/lib/native";
import { useCase, useRunner, type CaseRow, type FileMeta, type Row, type Source } from "@/lib/runner";
import { cn } from "@/lib/utils";

const STAGES = ["Brand support", "Grievance officer", "Public post", "Consumer helpline", "e-Daakhil"];
type RailTab = "details" | "files" | "browser";

export function CaseRoute() {
  const { id } = useParams();
  const { api, caseVersion, streams } = useRunner();
  const { data, missing } = useCase(id);
  // Breakpoints follow the space the case actually has (window minus sidebar), not the window:
  // the conversation keeps at least 520px; below that, panels slide over it instead.
  const root = useRef<HTMLDivElement>(null);
  const [rootW, setRootW] = useState(() => window.innerWidth - 256);
  useEffect(() => {
    const el = root.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setRootW(e.contentRect.width));
    ro.observe(el);
    return () => ro.disconnect();
  });
  const wide = rootW >= 860;
  const [railOpen, setRailOpen] = useState<boolean | null>(null);
  const [tab, setTab] = useState<RailTab>("details");
  const [preview, setPreview] = useState<string | null>(null);
  // "Ask for changes" on a plan: the next message from the box below goes to the plan.
  const [planChange, setPlanChange] = useState<{ rowId: string; title: string } | null>(null);
  // The file viewer's width: drag its left edge. Remembered between visits.
  const [viewerW, setViewerW] = useState(() => {
    try {
      return Number(localStorage.getItem("reco.viewerWidth")) || 520;
    } catch {
      return 520;
    }
  });
  const clampViewer = (w: number) => Math.round(Math.max(340, Math.min(w, rootW - 520)));
  const startResize = (e: React.PointerEvent) => {
    e.preventDefault();
    const right = root.current?.getBoundingClientRect().right ?? window.innerWidth;
    const move = (ev: PointerEvent) => setViewerW(clampViewer(right - ev.clientX));
    const up = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      document.body.style.cursor = "";
      document.body.style.userSelect = "";
      setViewerW((w) => {
        try {
          localStorage.setItem("reco.viewerWidth", String(w));
        } catch {
          /* private mode */
        }
        return w;
      });
    };
    document.body.style.cursor = "col-resize";
    document.body.style.userSelect = "none";
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  };
  const [browserFull, setBrowserFull] = useState(false);
  const actions = useCaseActions();
  const [dropping, setDropping] = useState(false);

  // A browser that starts mid-run opens full size the first time.
  const browserRow = data?.thread.findLast((r): r is Extract<Row, { type: "browser" }> => r.type === "browser");
  // Steel: its live view while it runs, its recording after.
  const browserMedia: BrowserMedia | undefined = browserRow
    ? {
        live: browserRow.status === "live" ? browserRow.live : undefined,
        sessions: (data?.thread ?? [])
          .filter((r): r is Extract<Row, { type: "browser" }> => r.type === "browser" && !!r.steel && r.status === "done")
          .reverse()
          .map((r) => ({ rowId: r.id, at: r.at, site: r.site })),
      }
    : undefined;
  const version = id ? caseVersion[id] ?? 0 : 0;
  useEffect(() => {
    setBrowserFull(false);
    setPreview(null);
    setPlanChange(null);
  }, [id]);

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

  // A new plan waiting for your OK opens in the side panel by itself (once).
  const seenPlan = useRef<string | null>(null);
  const pendingPlan = data?.thread.findLast((r) => r.type === "plan" && r.status === "pending")?.id ?? null;
  useEffect(() => {
    if (pendingPlan && pendingPlan !== seenPlan.current) {
      seenPlan.current = pendingPlan;
      setPreview(`plan:${pendingPlan}`);
    }
  }, [pendingPlan]);

  // Replies that arrive whole (no streaming) reveal block by block; ones that streamed don't
  // animate again. Rows already there when the case opened never animate.
  const known = useRef<Set<string> | null>(null);
  const streamedCase = useRef(false);
  if (streams[id ?? ""]) streamedCase.current = true;
  const fresh = useRef(new Set<string>());
  useEffect(() => {
    known.current = null;
    fresh.current = new Set();
    streamedCase.current = false;
  }, [id]);
  if (data && !known.current) known.current = new Set(data.thread.map((r) => r.id));
  if (data && known.current) {
    for (const r of data.thread) {
      if (known.current.has(r.id)) continue;
      known.current.add(r.id);
      if (r.type === "agent" && !streamedCase.current) fresh.current.add(r.id);
      if (r.type === "agent") streamedCase.current = false;
    }
  }

  // Open a case at its latest message; follow new messages while you're near the bottom.
  const scroller = useRef<HTMLDivElement>(null);
  const landed = useRef<string | null>(null);
  const rows = data?.thread.length ?? 0;
  useEffect(() => {
    const el = scroller.current;
    if (!el || !rows || !id) return;
    if (landed.current !== id) {
      landed.current = id;
      requestAnimationFrame(() => el.scrollTo({ top: el.scrollHeight }));
      return;
    }
    if (el.scrollHeight - el.scrollTop - el.clientHeight < 240) el.scrollTo({ top: el.scrollHeight, behavior: "smooth" });
  }, [id, rows]);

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
    if (f) return setPreview(f.id);
    const link = sourceLink(s);
    if (link) return void openExternal(link).catch((e) => toast.error(errorText(e)));
    // An email or note with no link: show what it says, and offer to find it in Gmail.
    toast(s.title, {
      description: s.excerpt ? `“${s.excerpt}”` : "From your email or Reco's notes.",
      action: { label: "Find in Gmail", onClick: () => void openExternal(`https://mail.google.com/mail/u/0/#search/${encodeURIComponent(s.title.replace(/^(re|fwd?):\s*/i, ""))}`) },
    });
  };
  // The approved plan Reco is working through, until every step is done.
  const activePlan = (() => {
    const p = [...data.thread].reverse().find((r): r is Extract<Row, { type: "plan" }> => r.type === "plan" && r.status === "approved");
    if (!p?.steps?.length) return null;
    const left = p.steps.some((_, i) => !["done", "skipped"].includes(p.progress?.[i] ?? "todo"));
    return left ? p : null;
  })();
  const pending = data.thread.filter((r) => (r.type === "approval" || r.type === "question" || r.type === "handoff" || r.type === "plan" || r.type === "connect") && r.status === "pending");
  const lastTools = data.thread.findLast((r) => r.type === "tools") as Extract<Row, { type: "tools" }> | undefined;
  const showWorking = c.running && !lastTools?.steps.some((s) => s.running);
  const streaming = (streams[c.id] ?? "").split(/\n\s*\**sources?\**:?\s*\n/i)[0].trim();

  return (
    <div ref={root} className="relative flex min-h-0 flex-1">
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
        <header className="flex h-12 flex-none items-center gap-2 pr-3 pl-4 group-data-[sidebar=closed]/main:pl-[var(--closed-pad)]">
          {actions.renaming === c.id ? (
            <div className="flex min-w-0 flex-1 items-center gap-2">
              <BrandLogo name={c.brand || c.title} />
              <RenameInput initial={c.title} onDone={(v) => void actions.finishRename(c, v)} onCancel={actions.cancelRename} className="max-w-[360px] text-[14px]" />
            </div>
          ) : (
            <CaseMenu c={c} actions={actions} />
          )}
          <div className="ml-auto flex items-center gap-0.5">
            <Button variant="ghost" size="icon-sm" className={cn("text-muted-foreground", open && "bg-muted text-foreground")} onClick={() => show(open ? tab : "details")} aria-label="Case details and files">
              <Icon icon={SidebarRightIcon} />
            </Button>
          </div>
        </header>

        <div ref={scroller} className="min-h-0 flex-1 overflow-y-auto">
          <div className="mx-auto flex max-w-[720px] flex-col gap-5 px-5 pt-6 pb-44 sm:px-6">
            {groupRows(data.thread).map((item, i) =>
              "kind" in item ? (
                <div
                  key={item.rows[0].id}
                  className="arrive sm:pl-9"
                  style={{ animationDelay: `${Math.min(i, 10) * 40}ms` }}
                  data-pending={item.rows.some((r) => r.status === "pending") || undefined}
                >
                  {item.kind === "question" ? (
                    <StackCarousel items={item.rows} isOpen={(r) => r.status === "pending"} render={(r) => <QuestionCard caseId={c.id} row={r} bare />} />
                  ) : (
                    <StackCarousel items={item.rows} isOpen={(r) => r.status === "pending"} render={(r) => <ActionCard caseId={c.id} row={r} bare />} />
                  )}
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
                    reveal={fresh.current.has(item.id)}
                  />
                </div>
              ),
            )}
            {streaming && <StreamBubble text={streaming} />}
            {showWorking && !streaming && (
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
            {pending.length > 0 && !planChange && (
              <button
                type="button"
                onClick={() => document.querySelector("[data-pending]")?.scrollIntoView({ behavior: "smooth", block: "center" })}
                className="glass mx-auto mb-2 flex w-fit items-center gap-2 rounded-full py-1.5 pr-2 pl-3 text-[13px] animate-in fade-in slide-in-from-bottom-1"
              >
                <span className="size-1.5 rounded-full bg-primary" />
                <span className="font-medium">{pending[0].type === "question" ? "Reco has a question" : pending[0].type === "handoff" ? "Your turn in the browser" : pending[0].type === "plan" ? "Reco has a plan for you" : pending[0].type === "connect" ? "Reco needs an app connected" : (pending[0] as Extract<Row, { type: "approval" }>).title}</span>
                <span className="rounded-full bg-primary px-2 py-0.5 text-[12px] font-medium text-primary-foreground">Review</span>
              </button>
            )}
            <Composer
              drawer={activePlan && <ActivePlan row={activePlan} working={!!c.running} />}
              context={planChange ? { label: `Changing the plan · ${planChange.title}`, onClear: () => setPlanChange(null) } : null}
              minRows={1}
              model={c.model}
              onModel={(m) => api?.patchCase(c.id, { model: m }).catch((e) => toast.error(errorText(e)))}
              disabled={!api}
              running={!!c.running}
              onStop={async () => {
                if (!api) return;
                try {
                  await api.stop(c.id);
                  // Stopped by accident? One tap carries on.
                  toast("Reco stopped", {
                    description: "Send a message whenever you want it to carry on.",
                    action: { label: "Undo", onClick: () => void api.message(c.id, "Carry on from where you stopped.", []).catch((e) => toast.error(errorText(e))) },
                  });
                } catch (e) {
                  toast.error(errorText(e));
                }
              }}
              placeholder={planChange ? "What should change in the plan?" : c.running ? "Reco is working. Your message will be read next" : "Message Reco"}
              onSubmit={async (text, files) => {
                if (!api) return;
                if (planChange) {
                  try {
                    await api.plan(c.id, planChange.rowId, false, undefined, text);
                    setPlanChange(null);
                    toast("Sent to Reco", { description: "It will update the plan and show it again." });
                  } catch (e) {
                    toast.error(errorText(e));
                  }
                  return;
                }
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

      {/* A file or draft opens beside the conversation and takes the rail's place while it's open. */}
      {/* Narrow windows: the viewer slides over the conversation instead of squeezing it. */}
      {preview && !wide && (
        <div className="absolute inset-y-0 right-0 z-30 flex w-[min(560px,92%)] flex-col bg-sidebar shadow-[-12px_0_40px_-12px_rgb(0_0_0/0.25)] animate-in fade-in slide-in-from-right-6 duration-300">
          <SidePanel key={preview} id={preview} caseId={c.id} thread={data.thread} onClose={() => setPreview(null)} onAskChanges={(rowId, title) => setPlanChange({ rowId, title })} />
        </div>
      )}
      <aside
        className={cn(
          "relative flex flex-none flex-col overflow-hidden bg-sidebar",
          !(preview && wide) && "transition-[width] duration-300 ease-out",
          preview && wide ? "" : open ? "w-[300px]" : "w-0",
        )}
        style={preview && wide ? { width: clampViewer(viewerW) } : undefined}
        aria-hidden={!open && !(preview && wide)}
      >
        {preview && wide ? (
          <div key={preview} className="flex min-h-0 w-full flex-1 flex-col animate-in fade-in slide-in-from-right-3 duration-300">
            {/* Drag to resize */}
            <div
              role="separator"
              aria-orientation="vertical"
              aria-label="Resize document"
              onPointerDown={startResize}
              onDoubleClick={() => setViewerW(520)}
              className="group absolute inset-y-0 left-0 z-10 w-2 cursor-col-resize"
            >
              <span className="absolute top-1/2 left-0.5 h-10 w-1 -translate-y-1/2 rounded-full bg-foreground/15 opacity-0 transition-opacity group-hover:opacity-100" />
            </div>
            <SidePanel id={preview} caseId={c.id} thread={data.thread} onClose={() => setPreview(null)} onAskChanges={(rowId, title) => setPlanChange({ rowId, title })} />
          </div>
        ) : (
          <div className="flex min-h-0 w-[300px] flex-1 flex-col">
            <Rail media={browserMedia} yourTurn={data.thread.some((r) => r.type === "handoff" && r.status === "pending")} c={c} files={data.files} tab={tab} setTab={setTab} hasBrowser={!!browserRow} version={version} site={browserRow?.site ?? ""} onPreview={setPreview} onExpandBrowser={() => setBrowserFull(true)} />
          </div>
        )}
      </aside>
      {browserRow && (
        <BrowserFull
          media={browserMedia}
          yourTurn={data.thread.some((r) => r.type === "handoff" && r.status === "pending")}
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
  reveal,
}: {
  reveal?: boolean;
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
          <div className="selectable max-w-[85%] rounded-card bg-secondary px-4 py-2.5 text-[15px] leading-relaxed whitespace-pre-wrap text-secondary-foreground">{row.text}</div>
          {row.delivery && <Delivery caseId={caseId} state={row.delivery} />}
        </div>
      );
    case "agent":
      return (
        <div className="group/msg flex gap-3">
          <Logo className="mt-1 size-6" />
          <div className="min-w-0 flex-1">
            <CitedText text={row.text} sources={row.sources ?? []} onOpen={onSource} reveal={reveal} />
            {!!row.sources?.length && (
              <div className="mt-3 flex flex-wrap gap-1.5">
                {row.sources.map((s, i) => (
                  <button
                    key={`${s.title}-${i}`}
                    type="button"
                    onClick={() => onSource(s)}
                    className="inline-flex items-center gap-1.5 rounded-inner bg-secondary/70 py-1 pr-2.5 pl-1 text-[12px] text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
                  >
                    <span className="inline-flex size-4 items-center justify-center rounded-[6px] bg-background text-[10px] font-semibold tabular-nums">{i + 1}</span>
                    <SiteIcon source={s} />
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
    case "agents":
      return <AgentsBlock row={row} />;
    case "question":
      return (
        <div className="sm:pl-9" data-pending={row.status === "pending" || undefined}>
          <div className="rounded-card bg-secondary/70 p-4 sm:p-5">
            <QuestionCard caseId={caseId} row={row} bare />
          </div>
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
    case "connect":
      return (
        <div className="sm:pl-9" data-pending={row.status === "pending" || undefined}>
          <ConnectCard caseId={caseId} row={row} />
        </div>
      );
    case "plan":
      return (
        <div className="pl-9" data-pending={row.status === "pending" || undefined}>
          <PlanChip row={row} onOpen={() => onPreview(`plan:${row.id}`)} />
        </div>
      );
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

/** Under a message sent while Reco worked: Queued with Send now, then Seen once Reco read it. */
function Delivery({ caseId, state }: { caseId: string; state: "queued" | "seen" }) {
  const { api } = useRunner();
  const [sending, setSending] = useState(false);
  if (state === "seen") return <span className="pr-1 text-[11px] text-muted-foreground animate-in fade-in">Seen</span>;
  return (
    <span className="flex items-center gap-2 pr-1 text-[11px] text-muted-foreground">
      Queued
      <button
        type="button"
        disabled={sending}
        onClick={async () => {
          setSending(true);
          try {
            await api?.sendNow(caseId);
          } catch (e) {
            toast.error(errorText(e));
          }
        }}
        className="rounded-md bg-secondary px-2 py-0.5 font-medium text-foreground transition-colors hover:bg-accent disabled:opacity-60"
      >
        Send now
      </button>
    </span>
  );
}

/** Reco's reply as it's being written: each new word comes in from a soft blur. */
function StreamBubble({ text }: { text: string }) {
  const paragraphs = text.split(/\n{2,}/);
  let n = 0;
  return (
    <div className="flex gap-3">
      <Logo className="mt-1 size-6" />
      <div className="min-w-0 flex-1 font-serif text-[16px] leading-[1.65]">
        {paragraphs.map((p, pi) => (
          <p key={pi} className={cn("whitespace-pre-wrap", pi > 0 && "mt-3")}>
            {p.split(/(\s+)/).map((w) => {
              const key = n++;
              return /^\s+$/.test(w) ? w : (
                <span key={key} className="stream-word">
                  {w.replace(/\*\*/g, "")}
                </span>
              );
            })}
          </p>
        ))}
      </div>
    </div>
  );
}

/** What the side panel shows: a plan ("plan:<row id>") or a file. */
function SidePanel({
  id,
  caseId,
  thread,
  onClose,
  onAskChanges,
}: {
  id: string;
  caseId: string;
  thread: Row[];
  onClose: () => void;
  onAskChanges: (rowId: string, title: string) => void;
}) {
  if (id.startsWith("plan:")) {
    const row = thread.find((r) => r.id === id.slice(5));
    if (row?.type === "plan") return <PlanPanel caseId={caseId} row={row} onClose={onClose} onAskChanges={() => onAskChanges(row.id, row.title)} />;
    return null;
  }
  return <FileViewer fileId={id} onClose={onClose} />;
}

/**
 * The active plan, pinned above the message box like Claude's live task list: the current step with
 * a spinner. The arrow opens every step: done ones get a green tick, the active one shimmers, the
 * rest wait, dimmed.
 */
function ActivePlan({ row, working }: { row: Extract<Row, { type: "plan" }>; working: boolean }) {
  const [open, setOpen] = useState(false);
  const steps = row.steps ?? [];
  const status = (i: number) => row.progress?.[i] ?? "todo";
  const doing = steps.findIndex((_, i) => status(i) === "doing");
  const current = doing >= 0 ? doing : steps.findIndex((_, i) => status(i) === "todo");
  // Only moves while Reco is actually working; on hold or waiting, everything holds still.
  const live = working && !row.held;
  const shimmer = live ? shimmerText : "text-foreground";
  const mark = (i: number) => {
    const p = status(i);
    if (p === "done" || p === "skipped")
      return (
        <span className="inline-flex size-4 items-center justify-center rounded-full bg-success text-white">
          <Icon icon={Tick02Icon} className="size-2.5" strokeWidth={3} />
        </span>
      );
    if (p === "yours")
      return (
        <span className="inline-flex size-4 items-center justify-center rounded-full bg-primary/15 text-primary">
          <Icon icon={UserIcon} className="size-2.5" strokeWidth={2.4} />
        </span>
      );
    if (i === current) return <SparkSpinner active={live} />;
    return <span className="size-3.5 rounded-full shadow-[inset_0_0_0_1.5px_color-mix(in_oklch,var(--foreground)_22%,transparent)]" />;
  };
  const label = (i: number) => {
    const p = status(i);
    if (p === "done" || p === "skipped") return "text-foreground/80";
    if (p === "yours") return "text-foreground/80";
    if (i === current) return cn("font-medium", shimmer);
    return "text-muted-foreground/60";
  };

  // Open: every step, the active one with the arrow to fold it back. Closed: just the active step.
  return (
    <button type="button" onClick={() => setOpen(!open)} aria-expanded={open} className="block w-full px-4 pt-2.5 pb-1 text-left">
      {open ? (
        <ol className="grid gap-2 animate-in fade-in slide-in-from-bottom-1 duration-200">
          {steps.map((s, i) => (
            <li key={i} className="flex items-center gap-2.5 text-[12.5px]">
              <span className="inline-flex size-4 flex-none items-center justify-center">{mark(i)}</span>
              <span className={cn("min-w-0 flex-1 truncate", label(i))}>{s}</span>
              {status(i) === "yours" && <span className="flex-none text-[11px] text-muted-foreground">You</span>}
              {i === steps.length - 1 && <Icon icon={ArrowUp01Icon} className="size-3.5 flex-none rotate-180 text-muted-foreground" />}
            </li>
          ))}
        </ol>
      ) : (
        <span className="flex items-center gap-2.5">
          <span className="inline-flex size-4 flex-none items-center justify-center">{current >= 0 ? mark(current) : <SparkSpinner active={false} />}</span>
          <span className={cn("min-w-0 flex-1 truncate text-[12.5px]", current >= 0 ? label(current) : "font-medium")}>{current >= 0 ? steps[current] : row.title}</span>
          {row.held ? (
            <span title={row.held} className="flex-none rounded-full bg-secondary px-2 py-0.5 text-[11px] text-muted-foreground">
              On hold
            </span>
          ) : (
            !working && current >= 0 && <span className="flex-none text-[11px] text-muted-foreground">Paused</span>
          )}
          <Icon icon={ArrowUp01Icon} className="size-3.5 flex-none text-muted-foreground" />
        </span>
      )}
    </button>
  );
}

type QuestionRow = Extract<Row, { type: "question" }>;
type ApprovalRow = Extract<Row, { type: "approval" }>;
type Stack = { kind: "question"; rows: QuestionRow[] } | { kind: "approval"; rows: ApprovalRow[] };

/**
 * Questions or approvals that arrive back to back become one stack; everything else stays as it is.
 * Questions the user skipped (by writing a message instead) are hidden.
 */
function groupRows(thread: Row[]): (Row | Stack)[] {
  const out: (Row | Stack)[] = [];
  for (const row of thread) {
    if (row.type === "question" && (row.status === "skipped" || !row.question || row.question === "undefined")) continue;
    const last = out[out.length - 1];
    const stackable = row.type === "question" || row.type === "approval";
    if (stackable && last && "kind" in last && last.kind === row.type) {
      (last.rows as Row[]).push(row);
    } else if (stackable && last && !("kind" in last) && last.type === row.type) {
      out[out.length - 1] = { kind: row.type, rows: [last, row] } as Stack;
    } else out.push(row);
  }
  return out;
}

/**
 * Agent replies: real markdown (bold, lists, headings) with [n] citations. Hovering a citation
 * shows the source and highlights the claim it backs.
 */
function CitedText({ text, sources, onOpen, reveal }: { text: string; sources: Source[]; onOpen: (s: Source) => void; reveal?: boolean }) {
  const [active, setActive] = useState<number | null>(null);
  const md = useMemo(() => withCitationLinks(text), [text]);
  const ctx = useMemo(() => ({ active, setActive, sources, onOpen }), [active, sources, onOpen]);
  return (
    <CiteCtx.Provider value={ctx}>
      <div className={cn("selectable font-serif text-[16px] leading-[1.65] [&>*:first-child]:mt-0 [&>*:last-child]:mb-0", reveal && "reveal-blocks")}>
        <ReactMarkdown skipHtml remarkPlugins={[remarkGfm]} components={MD}>
          {md}
        </ReactMarkdown>
      </div>
    </CiteCtx.Provider>
  );
}

/** What citations need, passed by context so the markdown components below never change identity. */
const CiteCtx = createContext<{ active: number | null; setActive: (n: number | null) => void; sources: Source[]; onOpen: (s: Source) => void }>({
  active: null,
  setActive: () => {},
  sources: [],
  onOpen: () => {},
});

function CiteLink({ href, children }: { href?: string; children?: React.ReactNode }) {
  const { active, setActive, sources, onOpen } = useContext(CiteCtx);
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
}

// Defined once. Rebuilding these on every render remounted each citation, which closed and
// reopened its hover card in a loop.
const MD: Components = {
  ...gfmBlocks,
  p: ({ children }) => <p className="my-3">{children}</p>,
  h1: ({ children }) => <div className="mt-5 mb-2 text-[20px] font-semibold">{children}</div>,
  h2: ({ children }) => <div className="mt-5 mb-2 text-[18px] font-semibold">{children}</div>,
  h3: ({ children }) => <div className="mt-4 mb-1.5 text-[16px] font-semibold">{children}</div>,
  ul: ({ children }) => (
    <ul className="my-3 grid gap-1.5 [&>li]:relative [&>li]:pl-5 [&>li]:before:absolute [&>li]:before:top-[0.72em] [&>li]:before:left-1 [&>li]:before:size-1.5 [&>li]:before:rounded-full [&>li]:before:bg-muted-foreground/45 [&>li.task-list-item]:pl-0 [&>li.task-list-item]:before:hidden">
      {children}
    </ul>
  ),
  ol: ({ children }) => <ol className="my-3 grid list-decimal gap-1.5 pl-6 marker:font-sans marker:text-[14px] marker:text-muted-foreground [&>li]:pl-1">{children}</ol>,
  li: ({ children, className }) => <li className={className}>{children}</li>,
  strong: ({ children }) => <strong className="font-semibold">{children}</strong>,
  em: ({ children }) => <em className="italic">{children}</em>,
  code: ({ className, children }) =>
    /language-/.test(className ?? "") || String(children).includes("\n") ? <code>{children}</code> : <span className="rounded bg-secondary px-1 py-0.5 font-sans text-[0.9em]">{children}</span>,
  hr: () => <div className="my-4" />,
  a: ({ href, children }) => <CiteLink href={href}>{children}</CiteLink>,
};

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

/** The link a source points to: its URL, or a bare domain written as its title ("frostline.in/warranty"). */
function sourceLink(s: Source): string | undefined {
  if (s.url) return s.url;
  const m = s.title.trim().match(/^(?:https?:\/\/)?(?:www\.)?(?:[a-z0-9-]+\.)+([a-z]{2,})(\/\S*)?$/i);
  if (!m) return undefined;
  if (!m[2] && /^(md|txt|pdf|png|jpe?g|webp|gif|heic|docx?|eml|msg|csv|json|xlsx?|pptx?|rtf|pages|zip)$/i.test(m[1])) return undefined;
  return s.title.trim().startsWith("http") ? s.title.trim() : `https://${s.title.trim()}`;
}

/** The website's own icon before a web source's title; nothing for emails and files. */
function SiteIcon({ source, className }: { source: Source; className?: string }) {
  const [failed, setFailed] = useState(false);
  const link = sourceLink(source);
  if (!link || failed) return null;
  let host = "";
  try {
    host = new URL(link).hostname.replace(/^www\./, "");
  } catch {
    return null;
  }
  return <img src={`https://icons.duckduckgo.com/ip3/${host}.ico`} alt="" onError={() => setFailed(true)} className={cn("size-3.5 flex-none rounded-[3px]", className)} draggable={false} />;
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
          <SiteIcon source={source} className="size-4" />
          <span className="min-w-0 flex-1 truncate text-[13px] font-medium" title={source.title}>
            {source.title}
          </span>
        </div>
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
  yourTurn,
  media,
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
  yourTurn?: boolean;
  media?: BrowserMedia;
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
          <BrowserDocked caseId={c.id} version={version} site={site} onExpand={onExpandBrowser} yourTurn={yourTurn} media={media} />
        ) : tab === "details" ? (
          <div className="flex flex-col gap-6 px-4 pt-3 pb-6">
            <div className="flex flex-col items-start gap-3 rounded-card bg-background p-3">
              {c.brand ? <BrandLogo name={c.brand} className="size-10 rounded-inner" /> : <KindTile kind={c.kind} className="size-10 rounded-inner" />}
              <div className="px-1 leading-tight">
                <div className="text-[15px] font-medium">{c.brand || "Brand not set yet"}</div>
                <div className="mt-0.5 text-[13px] text-muted-foreground">
                  {c.kind === "Other" ? "Case" : c.kind} · opened {when(c.createdAt)}
                </div>
              </div>
              <div className="mt-1 grid w-full grid-cols-2 gap-2">
                <Fact label="Amount" value={c.amount ?? "—"} />
                <Fact label="Next check" value={c.paused ? "Paused" : nextCheck} />
                <Fact label="Order" value={c.orderRef ?? "—"} wrap="id" />
                <Fact label="Goal" value={c.goal ?? "Working it out"} wrap="text" muted={!c.goal} />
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

/** One fact on the case card. `wrap` lets long values show in full: an order ID breaks anywhere, the goal wraps by word. */
function Fact({ label, value, wrap, muted }: { label: string; value: string; wrap?: "id" | "text"; muted?: boolean }) {
  return (
    <div className="min-w-0 rounded-inner bg-sidebar px-3 py-2" title={value}>
      <div className="text-[11px] text-muted-foreground">{label}</div>
      <div
        className={cn(
          "selectable mt-0.5 text-[13px] font-medium tabular-nums",
          wrap === "text" ? "line-clamp-4 leading-snug" : wrap === "id" ? "leading-snug break-all" : "truncate",
          muted && "font-normal text-muted-foreground",
        )}
      >
        {value}
      </div>
    </div>
  );
}
