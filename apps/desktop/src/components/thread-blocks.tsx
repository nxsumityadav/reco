import {
  Add01Icon,
  ArrowExpandIcon,
  ArrowRight01Icon,
  Attachment01Icon,
  Brain02Icon,
  BrowserIcon,
  Cancel01Icon,
  Copy01Icon,
  File01Icon,
  FolderOpenIcon,
  Globe02Icon,
  Loading03Icon,
  Location01Icon,
  Mail01Icon,
  MapsLocation01Icon,
  McpServerIcon,
  PencilEdit02Icon,
  PlayIcon,
  CursorPointer01Icon,
  Refresh01Icon,
  SecurityCheckIcon,
  SecurityLockIcon,
  SmartPhone01Icon,
  Tick02Icon,
  UserIcon,
} from "@hugeicons/core-free-icons";
import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router";
import { toast } from "sonner";
import { fileIcon } from "@/components/file-preview";
import { Markdown } from "@/components/markdown";
import { SparkSpinner, shimmerText } from "@/components/spark-spinner";
import { FileTypeIcon } from "@/components/file-type-icon";
import { Icon, type IconData } from "@/components/icon";
import { Segmented } from "@/components/segmented";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { errorText } from "@/lib/native";
import { useRunner, type FileMeta, type Row } from "@/lib/runner";
import { cn } from "@/lib/utils";

const toolIcon: Record<string, IconData> = {
  gmail: Mail01Icon,
  file: File01Icon,
  memory: Brain02Icon,
  search: Globe02Icon,
  browser: BrowserIcon,
  cases: FolderOpenIcon,
  artifact: PencilEdit02Icon,
  mcp: McpServerIcon,
};

function fmtSecs(n: number) {
  return n < 60 ? `${n < 10 ? n.toFixed(1) : Math.round(n)}s` : `${Math.floor(n / 60)}m ${Math.round(n % 60)}s`;
}

/** What Reco did before answering. Live while it runs, collapsed after. */
export function ToolsBlock({ row }: { row: Extract<Row, { type: "tools" }> }) {
  const running = row.steps.some((s) => s.running);
  const [open, setOpen] = useState(false);
  const total = row.steps.reduce((t, s) => t + (s.secs ?? 0), 0);
  // Steps stay tucked away (even while running): just the current step, one line, until you open it.
  const show = open;
  const current = row.steps.find((s) => s.running);

  return (
    <div className="pl-9">
      <button
        type="button"
        onClick={() => setOpen(!open)}
        aria-expanded={show}
        className="group flex items-center gap-1.5 text-[12.5px] text-muted-foreground/80 transition-colors hover:text-foreground"
      >
        {running ? (
          <span className="bg-gradient-to-r from-muted-foreground via-foreground to-muted-foreground bg-[length:200%_100%] bg-clip-text text-transparent [animation:reco-shimmer_2s_linear_infinite]">
            {current?.label ?? "Working"}…
          </span>
        ) : (
          <span>{row.title}</span>
        )}
        {!running && total > 0 && <span className="text-muted-foreground/70 tabular-nums">{fmtSecs(total)}</span>}
        <Icon icon={ArrowRight01Icon} className={cn("size-3 transition-transform duration-200", show && "rotate-90")} />
      </button>
      <div className={cn("grid transition-[grid-template-rows,opacity] duration-200 ease-out", show ? "grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0")}>
        <div className="overflow-hidden">
          <ol className="grid gap-2.5 pt-3 pb-1">
            {row.steps.map((s, i) => (
              <li key={i} className="flex min-w-0 items-center gap-2 text-[13px]">
                <Icon icon={s.running ? Loading03Icon : (toolIcon[s.kind] ?? McpServerIcon)} className={cn("size-3.5 flex-none text-muted-foreground", s.running && "animate-spin")} />
                <span className="flex-none whitespace-nowrap text-foreground/85">{s.label}</span>
                {s.detail && <span className="min-w-0 flex-1 truncate text-muted-foreground" title={s.detail}>{s.detail}</span>}
                {s.secs !== undefined && <span className="ml-auto flex-none pl-3 text-[12px] text-muted-foreground/70 tabular-nums">{fmtSecs(s.secs)}</span>}
              </li>
            ))}
          </ol>
        </div>
      </div>
    </div>
  );
}

/** Seconds since `since`, ticking every second while `live`. */
function useElapsed(since: string, live: boolean) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!live) return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [live]);
  return Math.max(0, (now - Date.parse(since)) / 1000);
}

/**
 * Helpers Reco ran at the same time, each on its own question, like Claude's sub-agents. Tucked
 * into one line with a live timer; open it to see each helper, its time and what it found.
 */
export function AgentsBlock({ row }: { row: Extract<Row, { type: "agents" }> }) {
  const running = row.helpers.some((h) => h.status === "running");
  const [open, setOpen] = useState(false);
  const [openIx, setOpenIx] = useState<number | null>(null);
  const elapsed = useElapsed(row.at, running);
  const total = running ? elapsed : Math.max(0, ...row.helpers.map((h) => h.secs ?? 0));
  const n = row.helpers.length;
  return (
    <div className="pl-9">
      <button
        type="button"
        onClick={() => setOpen(!open)}
        aria-expanded={open}
        className="group flex items-center gap-1.5 text-[12.5px] text-muted-foreground/80 transition-colors hover:text-foreground"
      >
        <span className={cn(running && shimmerText)}>{running ? `${n} agents researching` : `${n} agents researched`}</span>
        {total > 0 && <span className="text-muted-foreground/70 tabular-nums">{fmtSecs(Math.round(total))}</span>}
        <Icon icon={ArrowRight01Icon} className={cn("size-3 transition-transform duration-200", open && "rotate-90")} />
      </button>
      <div className={cn("grid transition-[grid-template-rows,opacity] duration-200 ease-out", open ? "grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0")}>
        <div className="overflow-hidden">
          <ol className="mt-3 grid grid-cols-[minmax(0,1fr)] gap-0.5 rounded-card bg-card p-1.5 ring-1 ring-border/70">
            {row.helpers.map((h, i) => {
              const shown = openIx === i;
              const secs = h.status === "running" ? elapsed : h.secs;
              return (
                <li key={i} className={cn("rounded-inner transition-colors", shown && "bg-secondary/50")}>
                  <button
                    type="button"
                    disabled={!h.finding}
                    onClick={() => setOpenIx(shown ? null : i)}
                    aria-expanded={shown}
                    className="flex w-full items-start gap-2.5 rounded-inner px-2.5 py-2 text-left transition-colors enabled:hover:bg-secondary/50"
                  >
                    <span className="mt-0.5 inline-flex size-[18px] flex-none items-center justify-center">
                      {h.status === "running" ? (
                        <SparkSpinner />
                      ) : h.status === "done" ? (
                        <span className="inline-flex size-[18px] items-center justify-center rounded-full bg-success text-white animate-in zoom-in-50 duration-200">
                          <Icon icon={Tick02Icon} className="size-3" strokeWidth={2.6} />
                        </span>
                      ) : (
                        <span className="inline-flex size-[18px] items-center justify-center rounded-full bg-destructive/15 text-destructive">
                          <Icon icon={Cancel01Icon} className="size-3" strokeWidth={2.4} />
                        </span>
                      )}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span title={h.task} className={cn("block truncate text-[13.5px] leading-snug", h.status === "running" ? shimmerText : "text-foreground/90")}>{h.title ?? h.task}</span>
                      <span className="mt-0.5 block text-[12px] text-muted-foreground tabular-nums">
                        {h.status === "running" ? "Running" : h.status === "done" ? "Ran" : "Stopped"}
                        {secs !== undefined && ` ${fmtSecs(Math.round(secs * 10) / 10)}`}
                        {h.tools > 0 && ` · ${h.tools} ${h.tools === 1 ? "lookup" : "lookups"}`}
                      </span>
                    </span>
                    {h.finding && <Icon icon={ArrowRight01Icon} className={cn("mt-1 size-3 flex-none text-muted-foreground transition-transform duration-200", shown && "rotate-90")} />}
                  </button>
                  <div className={cn("grid transition-[grid-template-rows,opacity] duration-200 ease-out", shown ? "grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0")}>
                    <div className="overflow-hidden">
                      <div className="max-h-80 overflow-y-auto px-[38px] pb-3 text-muted-foreground">
                        {h.title && <p className="mb-2 text-[12.5px] leading-relaxed text-muted-foreground/80">{h.task}</p>}
                        <Markdown className="text-[13px] leading-relaxed">{h.finding ?? ""}</Markdown>
                      </div>
                    </div>
                  </div>
                </li>
              );
            })}
          </ol>
        </div>
      </div>
    </div>
  );
}

/** Reco asks before it guesses. Just the question, its choices, and an upload when it needs a document. */
export function QuestionCard({ caseId, row, bare }: { caseId: string; row: Extract<Row, { type: "question" }>; bare?: boolean }) {
  const { api } = useRunner();
  const [other, setOther] = useState("");
  const [files, setFiles] = useState<FileMeta[]>([]);
  const [busy, setBusy] = useState(false);
  // Shown at once on click, before the runner confirms, so a tap never looks lost.
  const [chosen, setChosen] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const answered = row.status === "answered" || chosen !== null;
  const answer = row.answer ?? chosen ?? undefined;

  const send = async (text: string) => {
    if (!api || busy || row.status !== "pending") return;
    setBusy(true);
    setChosen(text);
    try {
      await api.answer(caseId, row.id, text, files.map((f) => f.id));
    } catch (e) {
      setChosen(null);
      toast.error(errorText(e));
    } finally {
      setBusy(false);
    }
  };

  const upload = async (list: FileList | null) => {
    if (!api || !list?.length) return;
    try {
      const up = await api.upload([...list], caseId);
      setFiles((f) => [...f, ...up]);
    } catch (e) {
      toast.error(errorText(e));
    }
  };

  return (
    <div className={bare ? undefined : "pl-9"}>
      <div className="text-[15px] font-medium">{row.question}</div>
      <div className="mt-2.5 grid gap-0.5" role="radiogroup" aria-label={row.question}>
        {row.options.map((o) => {
          const picked = answer === o;
          return (
            <button
              key={o}
              type="button"
              role="radio"
              aria-checked={picked}
              disabled={answered || busy}
              onClick={() => send(o)}
              className={cn(
                "group flex w-fit items-center gap-3 py-1.5 text-left text-[14px] transition-colors",
                picked ? "font-medium text-foreground" : answered ? "text-muted-foreground/60" : "text-foreground/85 hover:text-foreground",
              )}
            >
              <span
                className={cn(
                  "relative inline-flex size-[18px] flex-none items-center justify-center rounded-full transition-all duration-200",
                  picked ? "bg-primary" : "shadow-[inset_0_0_0_1.5px_color-mix(in_oklch,var(--foreground)_28%,transparent)] group-hover:shadow-[inset_0_0_0_1.5px_var(--primary)]",
                )}
              >
                {picked && <span className="pop size-[7px] rounded-full bg-white" />}
              </span>
              {o}
            </button>
          );
        })}
        {!answered && (
          <form
            className="flex items-center gap-3 py-1.5"
            onSubmit={(e) => {
              e.preventDefault();
              if (other.trim() || files.length) void send(other.trim() || "Here are the files.");
            }}
          >
            <span className="inline-flex size-[18px] flex-none rounded-full shadow-[inset_0_0_0_1.5px_color-mix(in_oklch,var(--foreground)_18%,transparent)]" />
            <input
              value={other}
              onChange={(e) => setOther(e.target.value)}
              placeholder={row.options.length ? "Something else" : "Type your answer"}
              className="h-7 min-w-0 flex-1 bg-transparent text-[14px] outline-none placeholder:text-muted-foreground"
            />
          </form>
        )}
        {answered && answer && !row.options.includes(answer) && <div className="py-1.5 text-[14px] font-medium">{answer}</div>}
      </div>

      {row.acceptFiles && !answered && (
        <div className="mt-2 flex flex-wrap items-center gap-2">
          {files.map((f) => (
            <span key={f.id} className="inline-flex items-center gap-1.5 rounded-lg bg-secondary px-2.5 py-1 text-[12px]">
              <Icon icon={fileIcon[f.kind]} className="size-3.5 text-muted-foreground" />
              {f.name}
            </span>
          ))}
          <input ref={input} type="file" multiple hidden accept=".pdf,image/*,.txt,.eml" onChange={(e) => void upload(e.target.files)} />
          <Button variant="outline" size="sm" onClick={() => input.current?.click()}>
            <Icon icon={Attachment01Icon} className="size-3.5" />
            Upload a file
          </Button>
          {files.length > 0 && (
            <Button size="sm" disabled={busy} onClick={() => send(other.trim() || "Here are the files.")}>
              Send
            </Button>
          )}
        </div>
      )}
    </div>
  );
}

/** A document Reco wrote. Opens the preview. */
export function ArtifactCard({ row, onOpen }: { row: Extract<Row, { type: "artifact" }>; onOpen: () => void }) {
  return (
    <div className="pl-9">
      <button
        type="button"
        onClick={onOpen}
        className="lift group flex w-full items-center gap-3 rounded-card bg-card p-3 text-left ring-1 ring-border/70"
      >
        <span className="inline-flex size-10 flex-none items-center justify-center rounded-inner bg-secondary/60">
          <FileTypeIcon kind="doc" className="h-7 w-[21px]" />
        </span>
        <span className="min-w-0 flex-1 leading-tight">
          <span className="block truncate text-[14px] font-medium">{row.name}</span>
          <span className="mt-0.5 block truncate text-xs text-muted-foreground">{row.caption ?? "Draft by Reco"}</span>
        </span>
        <Icon icon={ArrowRight01Icon} className="size-4 text-muted-foreground transition-transform group-hover:translate-x-0.5" />
      </button>
    </div>
  );
}

/** The browser Reco is using on this Mac: a live screenshot, full size on demand. */
export function BrowserCard({
  caseId,
  row,
  version,
  onOpen,
}: {
  caseId: string;
  row: Extract<Row, { type: "browser" }>;
  version: number;
  onOpen: () => void;
}) {
  const { api } = useRunner();
  const [failed, setFailed] = useState(false);
  return (
    <div className="sm:pl-9">
      <div className="overflow-hidden rounded-2xl bg-card ring-1 ring-border/70">
        <div className="flex items-center gap-2.5 px-4 pt-3.5 pb-3">
          <span className="inline-flex size-6 items-center justify-center rounded-lg bg-secondary">
            <Icon icon={BrowserIcon} className="size-3.5" />
          </span>
          <div className="min-w-0 flex-1 leading-tight">
            <div className="truncate text-[13px] font-medium">Browser</div>
            <div className="flex items-center gap-1 truncate text-[12px] text-muted-foreground">
              {row.site && <Icon icon={SecurityCheckIcon} className="size-3.5 text-success" />}
              {row.site || "Starting…"}
            </div>
          </div>
        </div>
        <button type="button" onClick={onOpen} className="group relative mx-3 mb-3 block w-[calc(100%-1.5rem)] overflow-hidden rounded-xl bg-background ring-1 ring-border/60" aria-label="Open browser">
          {api && !failed ? (
            <img src={api.shotUrl(caseId, version)} alt="" onError={() => setFailed(true)} onLoad={() => setFailed(false)} className="block max-h-[220px] w-full object-cover object-top" />
          ) : (
            <div className="flex h-[140px] items-center justify-center text-[12px] text-muted-foreground">Waiting for the first page…</div>
          )}
          <span className="absolute inset-0 flex items-center justify-center opacity-0 transition-opacity group-hover:bg-background/30 group-hover:opacity-100">
            <span className="glass inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[12px] font-medium">
              <Icon icon={ArrowExpandIcon} className="size-3.5" />
              Open
            </span>
          </span>
        </button>
      </div>
    </div>
  );
}

/**
 * Typing your private details into Reco's Chrome: click a field there, then a detail here. Hidden
 * until it's needed: it opens by itself when Reco hands the browser to you (a login, an OTP, a form
 * step), and otherwise sits behind one small link. The AI never sees these values.
 */
function BrowserTools({ caseId, yourTurn = false }: { caseId: string; yourTurn?: boolean }) {
  const { api, state } = useRunner();
  const navigate = useNavigate();
  const [busy, setBusy] = useState<string | null>(null);
  const [open, setOpen] = useState(yourTurn);
  useEffect(() => {
    if (yourTurn) setOpen(true);
  }, [yourTurn]);
  const saved = new Set(state?.runner.vault ?? []);
  const profile = state?.settings.profile;
  const fields = [
    { id: "name", label: "Name", icon: UserIcon, has: !!profile?.name },
    { id: "email", label: "Email", icon: Mail01Icon, has: !!profile?.email || saved.has("email") },
    { id: "phone", label: "Phone", icon: SmartPhone01Icon, has: saved.has("phone") },
    { id: "address", label: "Address", icon: Location01Icon, has: saved.has("address") },
    { id: "pin_code", label: "PIN code", icon: MapsLocation01Icon, has: saved.has("pin_code") },
  ] as const;
  const act = async (id: string, label: string, fn: () => Promise<unknown>) => {
    setBusy(id);
    try {
      await fn();
      if (id !== "refresh") toast(`Typed your ${label.toLowerCase()}`);
    } catch (e) {
      toast.error(errorText(e));
    } finally {
      setBusy(null);
    }
  };
  if (!api) return null;

  if (!open) {
    return (
      <button type="button" onClick={() => setOpen(true)} className="inline-flex items-center gap-1.5 self-start px-1 text-[12px] text-muted-foreground hover:text-foreground">
        <Icon icon={SecurityLockIcon} className="size-3.5" />
        Fill a field myself
      </button>
    );
  }

  return (
    <div className="rounded-xl bg-background p-3 ring-1 ring-border/60 animate-in fade-in slide-in-from-top-1 duration-200">
      <div className="flex items-center gap-2">
        <Icon icon={SecurityLockIcon} className="size-3.5 text-success" />
        <span className="min-w-0 flex-1 text-[12.5px] font-medium">{yourTurn ? "Your turn in the browser" : "Fill from your private details"}</span>
        <button
          type="button"
          disabled={!!busy}
          aria-label="Refresh the picture"
          title="Refresh the picture"
          onClick={() => void act("refresh", "", () => api.browserRefresh(caseId))}
          className="inline-flex size-6 items-center justify-center rounded-md text-muted-foreground hover:bg-accent hover:text-foreground"
        >
          <Icon icon={busy === "refresh" ? Loading03Icon : Refresh01Icon} className={cn("size-3.5", busy === "refresh" && "animate-spin")} />
        </button>
        {!yourTurn && (
          <button type="button" aria-label="Hide" title="Hide" onClick={() => setOpen(false)} className="inline-flex size-6 items-center justify-center rounded-md text-muted-foreground hover:bg-accent hover:text-foreground">
            <Icon icon={Cancel01Icon} className="size-3.5" />
          </button>
        )}
      </div>
      <p className="mt-1 text-[12px] leading-relaxed text-muted-foreground">Click a field in the browser, then tap what to type there.</p>
      <div className="mt-2.5 flex flex-wrap gap-1.5">
        {fields.map((f) =>
          f.has ? (
            <button
              key={f.id}
              type="button"
              disabled={!!busy}
              onClick={() => void act(f.id, f.label, () => api.browserFill(caseId, f.id))}
              className="inline-flex h-7 items-center gap-1.5 rounded-lg bg-secondary px-2.5 text-[12px] font-medium transition-colors hover:bg-accent disabled:opacity-60"
            >
              <Icon icon={busy === f.id ? Loading03Icon : f.icon} className={cn("size-3.5", busy === f.id && "animate-spin")} />
              {f.label}
            </button>
          ) : (
            <button
              key={f.id}
              type="button"
              onClick={() => navigate("/settings/profile")}
              title={`Add your ${f.label.toLowerCase()} in Profile`}
              className="inline-flex h-7 items-center gap-1 rounded-lg border border-dashed border-border px-2.5 text-[12px] text-muted-foreground hover:border-foreground/30 hover:text-foreground"
            >
              <Icon icon={Add01Icon} className="size-3" />
              {f.label}
            </button>
          ),
        )}
      </div>
    </div>
  );
}

/** What the browser panel shows: the cloud browser live, earlier sessions to replay, or Chrome's picture. */
export interface BrowserMedia {
  live?: string;
  /** Finished cloud-browser sessions in this case, newest first. */
  sessions?: { rowId: string; at: string; site: string }[];
}

/**
 * A cloud browser, live. Reco's own picture of the page shows first, refreshed every second or so.
 * Steel's player goes on top once it shows a frame; it only connects once per session, so whenever
 * it can't (the panel was reopened, or it times out) the picture stays. Take control: Reco stops,
 * and your clicks, scrolls and typing go to the page until you hand it back.
 */
function LiveBrowser({ caseId, live, className, tall }: { caseId: string; live: string; className: string; tall?: boolean }) {
  const { api } = useRunner();
  const ref = useRef<HTMLIFrameElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const [player, setPlayer] = useState<"connecting" | "ready" | "failed">("connecting");
  const [frame, setFrame] = useState<string | null>(null);
  const [control, setControl] = useState(false);
  const src = useMemo(() => {
    const u = new URL(live);
    u.searchParams.set("hideOverlay", "true");
    return u.toString();
  }, [live]);

  // Steel's player tells its parent how it's doing.
  useEffect(() => {
    setPlayer("connecting");
    const onMessage = (e: MessageEvent) => {
      if (e.source !== ref.current?.contentWindow || typeof e.data?.type !== "string") return;
      if (e.data.type === "steel:ready") setPlayer("ready");
      else if (["steel:error", "steel:disconnected", "steel:session-ended"].includes(e.data.type)) setPlayer("failed");
    };
    window.addEventListener("message", onMessage);
    const t = setTimeout(() => setPlayer((p) => (p === "connecting" ? "failed" : p)), 10_000);
    return () => {
      window.removeEventListener("message", onMessage);
      clearTimeout(t);
    };
  }, [src]);

  // Reco's picture, while Steel's player isn't showing: each frame loads fully before it's swapped in.
  useEffect(() => {
    if (!api || player === "ready") return;
    let stop = false;
    let n = 0;
    const tick = () => {
      if (stop) return;
      if (document.visibilityState !== "visible") return void setTimeout(tick, 1000);
      const url = api.frameUrl(caseId, n++);
      const img = new Image();
      img.onload = () => {
        if (!stop) setFrame(url);
        setTimeout(tick, control ? 500 : 1000);
      };
      img.onerror = () => setTimeout(tick, 2000);
      img.src = url;
    };
    tick();
    return () => {
      stop = true;
    };
  }, [api, caseId, player, control]);

  const send = (fn: () => Promise<unknown> | undefined) => void fn()?.catch((err) => toast.error(errorText(err)));
  const at = (el: HTMLElement, cx: number, cy: number) => {
    const r = el.getBoundingClientRect();
    return { x: (cx - r.left) / r.width, y: (cy - r.top) / r.height };
  };

  // Typing while in control: letters go in batches, special keys one by one.
  const typed = useRef("");
  const flush = useRef<ReturnType<typeof setTimeout> | null>(null);
  const sendText = () => {
    const text = typed.current;
    typed.current = "";
    if (text) send(() => api?.browserKeys(caseId, { text }));
  };
  const onKey = (e: React.KeyboardEvent) => {
    if (!control || e.nativeEvent.isComposing) return;
    const special: Record<string, string> = { Enter: "Enter", Tab: e.shiftKey ? "Shift+Tab" : "Tab", Backspace: "Backspace", Delete: "Delete", Escape: "Escape", ArrowUp: "ArrowUp", ArrowDown: "ArrowDown", ArrowLeft: "ArrowLeft", ArrowRight: "ArrowRight", Home: "Home", End: "End", PageUp: "PageUp", PageDown: "PageDown" };
    if ((e.metaKey || e.ctrlKey) && /^[acvxz]$/i.test(e.key)) {
      e.preventDefault();
      if (e.key.toLowerCase() === "v")
        void navigator.clipboard.readText().then((t) => t && send(() => api?.browserKeys(caseId, { text: t.slice(0, 500) })));
      else send(() => api?.browserKeys(caseId, { key: `Control+${e.key.toLowerCase()}` }));
      return;
    }
    if (special[e.key]) {
      e.preventDefault();
      sendText();
      send(() => api?.browserKeys(caseId, { key: special[e.key] }));
    } else if (e.key.length === 1 && !e.metaKey && !e.ctrlKey) {
      e.preventDefault();
      typed.current += e.key;
      if (flush.current) clearTimeout(flush.current);
      flush.current = setTimeout(sendText, 250);
    }
  };

  const takeControl = async () => {
    await api?.stop(caseId).catch(() => {});
    setControl(true);
    setTimeout(() => box.current?.focus(), 0);
  };
  const handBack = async () => {
    sendText();
    setControl(false);
    try {
      await api?.message(caseId, "I've finished in the browser. Carry on from the page as it is now.", []);
    } catch (e) {
      toast.error(errorText(e));
    }
  };
  const showPlayer = player === "ready" && !control;

  return (
    <div className={cn("relative flex flex-col gap-2", tall && "min-h-0 flex-1")}>
      <div
        ref={box}
        tabIndex={control ? 0 : -1}
        onKeyDown={onKey}
        className={cn(className, "relative overflow-hidden outline-none", control && "ring-2 ring-primary")}
      >
        {frame && !showPlayer && (
          <img
            src={frame}
            alt=""
            draggable={false}
            onClick={(e) => {
              if (!control) return;
              box.current?.focus();
              const p = at(e.currentTarget, e.clientX, e.clientY);
              send(() => api?.browserPointer(caseId, p));
            }}
            onWheel={(e) => control && send(() => api?.browserPointer(caseId, { ...at(e.currentTarget, e.clientX, e.clientY), dy: e.deltaY }))}
            className={cn("absolute inset-0 size-full object-contain", control ? "cursor-pointer" : "cursor-default")}
          />
        )}
        {!frame && !showPlayer && (
          <div className="absolute inset-0 flex items-center justify-center gap-2 text-[12px] text-white/70">
            <Icon icon={Loading03Icon} className="size-3.5 animate-spin" /> Connecting
          </div>
        )}
        {player !== "failed" && !control && (
          <iframe
            ref={ref}
            title="Live browser"
            src={src}
            allow="clipboard-read; clipboard-write"
            className={cn("absolute inset-0 size-full transition-opacity", showPlayer ? "opacity-100" : "pointer-events-none opacity-0")}
          />
        )}
        <div className="pointer-events-none absolute top-2 left-2 flex items-center gap-1.5 rounded-full bg-black/60 px-2 py-0.5 text-[11px] font-medium text-white">
          <span className="size-1.5 animate-pulse rounded-full bg-red-500" /> {control ? "You're in control" : "Live"}
        </div>
        <button
          type="button"
          aria-label="Copy live link"
          title="Copy live link (anyone with it can watch until the session ends)"
          onClick={() => {
            const u = new URL(live);
            u.searchParams.set("interactive", "false");
            void navigator.clipboard.writeText(u.toString());
            toast("Live link copied", { description: "Anyone with it can watch until the session ends." });
          }}
          className="absolute top-2 right-2 inline-flex size-7 items-center justify-center rounded-lg bg-black/60 text-white/80 hover:text-white"
        >
          <Icon icon={Copy01Icon} className="size-3.5" />
        </button>
      </div>
      <div className="flex items-center gap-2 px-1">
        {control ? (
          <>
            <span className="min-w-0 flex-1 text-[12px] text-muted-foreground">Click a field, then type. Reco waits until you hand back.</span>
            <Button size="sm" onClick={() => void handBack()}>
              Hand back to Reco
            </Button>
          </>
        ) : (
          <Button variant="secondary" size="sm" onClick={() => void takeControl()}>
            <Icon icon={CursorPointer01Icon} className="size-3.5" />
            Take control
          </Button>
        )}
      </div>
    </div>
  );
}

/**
 * A recording with speed buttons. hls.js streams it from the runner, which fetches Steel's pieces
 * ahead of playback and keeps them, so it starts quickly and 4× keeps up.
 */
function Recording({ caseId, rowId, className }: { caseId: string; rowId: string; className?: string }) {
  const { api } = useRunner();
  const video = useRef<HTMLVideoElement>(null);
  const [rate, setRate] = useState("1");
  const [state, setState] = useState<"loading" | "ready" | "missing">("loading");

  useEffect(() => {
    const el = video.current;
    if (!api || !el) return;
    setState("loading");
    const url = api.recordingUrl(caseId, rowId);
    let hls: import("hls.js").default | null = null;
    let gone = false;
    void import("hls.js").then(({ default: Hls }) => {
      if (gone) return;
      if (Hls.isSupported()) {
        hls = new Hls({ enableWorker: false, maxBufferLength: 60 }); // the app allows no blob: workers
        hls.on(Hls.Events.ERROR, (_e, d) => d.fatal && setState("missing"));
        hls.loadSource(url);
        hls.attachMedia(el);
      } else el.src = url;
    });
    return () => {
      gone = true;
      hls?.destroy();
    };
  }, [api, caseId, rowId]);

  useEffect(() => {
    if (video.current) video.current.playbackRate = Number(rate);
  }, [rate, state]);

  return (
    <div className={cn("flex min-h-0 flex-col gap-2", className)}>
      <div className="relative min-h-0 flex-1 overflow-hidden rounded-xl bg-black ring-1 ring-border/60">
        <video
          ref={video}
          controls
          autoPlay
          playsInline
          onLoadedMetadata={() => setState("ready")}
          onError={() => state === "loading" && setState("missing")}
          onRateChange={(e) => setRate(String(e.currentTarget.playbackRate))}
          className="size-full object-contain"
        />
        {state !== "ready" && (
          <div className="absolute inset-0 flex items-center justify-center gap-2 text-[12.5px] text-white/70">
            {state === "loading" ? (
              <>
                <Icon icon={Loading03Icon} className="size-3.5 animate-spin" /> Loading the recording
              </>
            ) : (
              "This recording isn't ready yet. Try again in a minute."
            )}
          </div>
        )}
      </div>
      <div className="flex items-center justify-between gap-2">
        <span className="text-[12px] text-muted-foreground">Speed</span>
        <Segmented
          size="sm"
          ariaLabel="Playback speed"
          value={rate}
          options={["1", "2", "3", "4"].map((v) => ({ value: v, label: `${v}×` }))}
          onChange={(v) => setRate(v)}
        />
      </div>
    </div>
  );
}

/** Earlier cloud-browser sessions: the list on the right, the chosen one playing on the left. */
function SessionsDialog({ caseId, sessions, open, onOpenChange }: { caseId: string; sessions: NonNullable<BrowserMedia["sessions"]>; open: boolean; onOpenChange: (o: boolean) => void }) {
  const [rowId, setRowId] = useState<string | null>(null);
  useEffect(() => {
    if (open) setRowId(sessions[0]?.rowId ?? null);
  }, [open]);
  const when = (at: string) => new Date(at).toLocaleString(undefined, { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex h-[min(640px,86svh)] flex-col gap-0 overflow-hidden p-0 sm:max-w-[min(1040px,94vw)]">
        <DialogTitle className="flex-none px-5 pt-4 pb-3 text-[14px] font-medium">Earlier sessions</DialogTitle>
        <div className="flex min-h-0 flex-1 gap-4 px-5 pb-5">
          <div className="flex min-h-0 min-w-0 flex-1 flex-col">
            {rowId ? <Recording key={rowId} caseId={caseId} rowId={rowId} className="flex-1" /> : <div className="m-auto text-[13px] text-muted-foreground">No earlier sessions yet.</div>}
          </div>
          <div className="flex w-[240px] flex-none flex-col gap-0.5 overflow-y-auto">
            {sessions.map((x) => (
              <button
                key={x.rowId}
                type="button"
                onClick={() => setRowId(x.rowId)}
                className={cn("flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-left transition-colors hover:bg-accent", rowId === x.rowId && "bg-accent")}
              >
                <Icon icon={PlayIcon} className="size-3.5 flex-none text-muted-foreground" />
                <span className="min-w-0 flex-1 leading-tight">
                  <span className="block truncate text-[13px]">{x.site || "Cloud browser"}</span>
                  <span className="block text-[11.5px] text-muted-foreground tabular-nums">{when(x.at)}</span>
                </span>
              </button>
            ))}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

/** "Earlier sessions (n)": opens the sessions popup. */
function SessionsButton({ caseId, media }: { caseId: string; media?: BrowserMedia }) {
  const [open, setOpen] = useState(false);
  const sessions = media?.sessions ?? [];
  if (!sessions.length) return null;
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className="inline-flex items-center gap-1.5 self-start px-1 text-[12px] text-muted-foreground hover:text-foreground">
        <Icon icon={PlayIcon} className="size-3.5" />
        Earlier sessions ({sessions.length})
      </button>
      <SessionsDialog caseId={caseId} sessions={sessions} open={open} onOpenChange={setOpen} />
    </>
  );
}

function BrowserView({ caseId, version, media, tall }: { caseId: string; version: number; media?: BrowserMedia; tall?: boolean }) {
  const { api } = useRunner();
  if (!api) return null;
  const frame = cn("w-full rounded-xl bg-black ring-1 ring-border/60", tall ? "min-h-[360px] flex-1" : "aspect-[16/10]");
  return (
    <div className={cn("flex flex-col gap-3", tall && "min-h-0 flex-1")}>
      {media?.live ? (
        <LiveBrowser caseId={caseId} live={media.live} className={frame} tall={tall} />
      ) : (
        <img src={api.shotUrl(caseId, version)} alt="" className={cn("block max-w-full", tall ? "mx-auto" : "w-full rounded-xl ring-1 ring-border/60")} />
      )}
    </div>
  );
}

export function BrowserFull({
  caseId,
  open,
  version,
  site,
  onClose,
  onDock,
  yourTurn,
  media,
}: {
  caseId: string;
  open: boolean;
  version: number;
  site: string;
  onClose: () => void;
  onDock: () => void;
  yourTurn?: boolean;
  media?: BrowserMedia;
}) {
  
  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="flex h-[min(780px,88svh)] flex-col gap-0 overflow-hidden p-0 sm:max-w-[min(1100px,94vw)]" showCloseButton={false}>
        <DialogTitle className="sr-only">Browser</DialogTitle>
        <div className="flex flex-none items-center gap-2 bg-secondary/60 px-3 py-2.5">
          <div className="flex h-8 min-w-0 flex-1 items-center gap-2 rounded-lg bg-background px-3 text-[13px] text-muted-foreground">
            <Icon icon={SecurityCheckIcon} className="size-3.5 text-success" />
            <span className="truncate">{site || "Starting…"}</span>
          </div>
          <Button variant="ghost" size="sm" className="text-muted-foreground" onClick={onDock}>
            Dock to side
          </Button>
          <Button variant="ghost" size="icon-sm" className="text-muted-foreground" onClick={onClose} aria-label="Close">
            <Icon icon={Cancel01Icon} />
          </Button>
        </div>
        <div className="flex min-h-0 flex-1 flex-col overflow-auto bg-background p-3">
          <BrowserView caseId={caseId} version={version} media={media} tall />
        </div>
        <div className="flex flex-none flex-col gap-2 px-4 pt-2.5 pb-3">
          <BrowserTools caseId={caseId} yourTurn={yourTurn} />
          <SessionsButton caseId={caseId} media={media} />
        </div>
      </DialogContent>
    </Dialog>
  );
}

export function BrowserDocked({ caseId, version, site, onExpand, yourTurn, media }: { caseId: string; version: number; site: string; onExpand: () => void; yourTurn?: boolean; media?: BrowserMedia }) {
  
  return (
    <div className="flex flex-col gap-3 px-3 pt-1 pb-4">
      <div className="flex items-center gap-2 px-1">
        <span className="min-w-0 flex-1 truncate text-[12px] text-muted-foreground">{site || "Starting…"}</span>
        <Button variant="ghost" size="icon-sm" className="text-muted-foreground" onClick={onExpand} aria-label="Open full size">
          <Icon icon={ArrowExpandIcon} />
        </Button>
      </div>
      <BrowserView caseId={caseId} version={version} media={media} />
      <BrowserTools caseId={caseId} yourTurn={yourTurn} />
      <SessionsButton caseId={caseId} media={media} />
    </div>
  );
}

/** Logins, OTPs and CAPTCHAs: the user does them, then hands back. */
export function HandoffCard({ caseId, row }: { caseId: string; row: Extract<Row, { type: "handoff" }> }) {
  const { api } = useRunner();
  const pending = row.status === "pending";
  return (
    <div className="pl-9">
      <div className="rounded-card bg-card p-4 ring-1 ring-border/70">
        <div className="text-[14px] font-medium">{pending ? "Your turn in the browser" : "You finished in the browser"}</div>
        <p className="mt-1 text-[13px] text-muted-foreground">{row.reason}</p>
        {pending && (
          <Button className="mt-3" onClick={() => api?.handBack(caseId, row.id).catch((e) => toast.error(errorText(e)))}>
            <Icon icon={Tick02Icon} strokeWidth={2} />
            I'm done
          </Button>
        )}
      </div>
    </div>
  );
}
