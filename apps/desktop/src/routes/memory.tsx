import { Add01Icon, Clock01Icon, Delete02Icon, MoreHorizontalIcon, RefreshIcon } from "@hugeicons/core-free-icons";
import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { DocEditor } from "@/components/doc-editor";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Icon } from "@/components/icon";
import { Logo } from "@/components/reco";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { errorText } from "@/lib/native";
import { useRunner } from "@/lib/runner";
import { useStore } from "@/lib/store";
import { cn } from "@/lib/utils";

interface MemFile {
  path: string;
  content: string;
}
type View = { kind: "file"; path: string } | { kind: "history" };

function titleOf(f: MemFile) {
  if (f.path === "MEMORY.md") return "Overview";
  return f.content.match(/^#\s+(.+)$/m)?.[1] ?? f.path.split("/").pop()!.replace(/\.md$/, "").replace(/[-_]/g, " ");
}
const groupLabel = (dir: string) => (dir === "" ? "You" : dir === "brands" ? "Brands" : dir === "cases" ? "Cases" : dir.charAt(0).toUpperCase() + dir.slice(1));
const ago = (iso: string) => new Date(iso).toLocaleString(undefined, { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });

export function MemoryRoute() {
  const { api, state } = useRunner();
  const { memoryAuto, setMemoryAuto } = useStore();
  const [files, setFiles] = useState<MemFile[]>([]);
  const [log, setLog] = useState<{ at: string; path: string; by: string }[]>([]);
  const [view, setView] = useState<View>({ kind: "file", path: "MEMORY.md" });
  const [confirm, setConfirm] = useState<"regenerate" | "delete" | null>(null);
  const [saved, setSaved] = useState(true);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);

  const load = useCallback(async () => {
    if (!api) return;
    const m = await api.memory();
    setFiles(m.files);
    setLog(m.log);
  }, [api]);

  // Reload when the agent writes memory (the runner emits a state event).
  useEffect(() => {
    void load();
  }, [load, state]);

  const file = view.kind === "file" ? (files.find((f) => f.path === view.path) ?? files[0]) : null;
  const groups = files.reduce<Record<string, MemFile[]>>((acc, f) => {
    const dir = f.path.includes("/") ? f.path.split("/")[0] : "";
    (acc[dir] ??= []).push(f);
    return acc;
  }, {});

  const edit = (path: string, content: string) => {
    setSaved(false);
    clearTimeout(timer.current);
    timer.current = setTimeout(async () => {
      try {
        await api?.saveMemory(path, content);
        setFiles((fs) => fs.map((f) => (f.path === path ? { ...f, content } : f)));
        setSaved(true);
      } catch (e) {
        toast.error(errorText(e));
      }
    }, 500);
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col md:flex-row">
      <div className="flex max-h-[40svh] flex-none flex-col bg-sidebar/60 md:max-h-none md:w-60">
        <div className="flex h-12 flex-none items-center gap-0.5 pr-2 pl-4 group-data-[sidebar=closed]/main:pl-[var(--closed-pad)]">
          <span className="flex-1 text-[14px] font-medium">Memory</span>
          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                variant="ghost"
                size="icon-sm"
                className={cn("text-muted-foreground", view.kind === "history" && "bg-accent text-foreground")}
                aria-label="Recent changes"
                onClick={() => setView(view.kind === "history" ? { kind: "file", path: "MEMORY.md" } : { kind: "history" })}
              >
                <Icon icon={Clock01Icon} />
              </Button>
            </TooltipTrigger>
            <TooltipContent>Recent changes</TooltipContent>
          </Tooltip>
          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                variant="ghost"
                size="icon-sm"
                className="text-muted-foreground"
                aria-label="New memory"
                onClick={async () => {
                  let n = 1;
                  while (files.some((f) => f.path === `note-${n}.md`)) n++;
                  const path = `note-${n}.md`;
                  await api?.saveMemory(path, "# New note\n\n");
                  await load();
                  setView({ kind: "file", path });
                }}
              >
                <Icon icon={Add01Icon} />
              </Button>
            </TooltipTrigger>
            <TooltipContent>New memory</TooltipContent>
          </Tooltip>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="ghost" size="icon-sm" className="text-muted-foreground" aria-label="More">
                <Icon icon={MoreHorizontalIcon} />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-56">
              <DropdownMenuItem onSelect={() => setConfirm("regenerate")}>
                <Icon icon={RefreshIcon} />
                Regenerate memories
              </DropdownMenuItem>
              <DropdownMenuItem variant="destructive" onSelect={() => setConfirm("delete")}>
                <Icon icon={Delete02Icon} />
                Delete all memories
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
          <ConfirmDialog
            open={confirm === "regenerate"}
            title="Regenerate all memories?"
            body="Reco clears its memory and rebuilds it from your profile and what it learned in each case. Notes you wrote yourself will be gone. This takes a minute."
            confirm="Regenerate"
            onConfirm={async () => {
              await api?.regenerateMemory();
              toast("Rebuilding memory", { description: "It fills in as Reco reads your cases." });
              setTimeout(() => void load(), 1500);
            }}
            onClose={() => setConfirm(null)}
          />
          <ConfirmDialog
            open={confirm === "delete"}
            title="Delete all memories?"
            body="Every memory file goes, including what Reco learned about you and the brands. Your cases stay. This can't be undone."
            confirm="Delete all"
            destructive
            onConfirm={async () => {
              await api?.wipeMemory();
              await load();
              setView({ kind: "file", path: "MEMORY.md" });
              toast("All memories deleted");
            }}
            onClose={() => setConfirm(null)}
          />
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto px-2 pb-3">
          {Object.entries(groups).map(([dir, list]) => (
            <div key={dir || "root"} className="mb-3">
              <div className="px-2.5 pb-1 text-[11px] font-medium text-muted-foreground">{groupLabel(dir)}</div>
              {list.map((f) => (
                <button
                  key={f.path}
                  type="button"
                  onClick={() => setView({ kind: "file", path: f.path })}
                  className={cn(
                    "flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-[13px] transition-colors hover:bg-accent",
                    file?.path === f.path && view.kind === "file" && "bg-accent font-medium",
                  )}
                >
                  <span className="min-w-0 flex-1 truncate">{titleOf(f)}</span>
                </button>
              ))}
            </div>
          ))}
        </div>
        <div className="hidden flex-none items-center gap-3 px-4 py-4 md:flex">
          <span className="min-w-0 flex-1 text-[13px]">Learn as it works</span>
          <Switch checked={memoryAuto} onCheckedChange={setMemoryAuto} aria-label="Auto-update memory" />
        </div>
      </div>

      {view.kind === "history" ? (
        <div className="min-h-0 flex-1 overflow-y-auto">
          <div className="mx-auto max-w-[640px] px-6 pt-14 pb-16 sm:px-8">
            <div className="font-serif text-[26px] font-medium tracking-[-0.01em]">Recent changes</div>
            {log.length === 0 ? (
              <p className="mt-6 text-[14px] text-muted-foreground">Nothing yet. Reco saves what it learns as it works on your cases.</p>
            ) : (
              <ol className="mt-8 grid gap-4">
                {log.map((c, i) => {
                  const f = files.find((x) => x.path === c.path);
                  return (
                    <li key={i} className="flex items-center gap-3">
                      {c.by === "agent" ? (
                        <Logo className="size-6" />
                      ) : (
                        <span className="inline-flex size-6 flex-none items-center justify-center rounded-full bg-primary/12 text-[9px] font-semibold text-primary">You</span>
                      )}
                      <button type="button" onClick={() => f && setView({ kind: "file", path: f.path })} className="min-w-0 flex-1 text-left text-[14px] hover:underline">
                        <span className="font-medium">{c.by === "agent" ? "Reco" : "You"}</span> updated {f ? titleOf(f) : c.path}
                      </button>
                      <span className="flex-none text-[12px] text-muted-foreground">{ago(c.at)}</span>
                    </li>
                  );
                })}
              </ol>
            )}
          </div>
        </div>
      ) : (
        file && (
          <div className="flex min-h-0 min-w-0 flex-1 flex-col">
            <header className="flex h-12 flex-none items-center gap-2 px-5 sm:px-8">
              <span className="text-[12px] text-muted-foreground">{saved ? "Saved" : "Saving…"}</span>
              {file.path !== "MEMORY.md" && (
                <Button
                  variant="ghost"
                  size="icon-sm"
                  className="ml-auto text-muted-foreground"
                  aria-label="Delete memory"
                  onClick={async () => {
                    await api?.deleteMemory(file.path);
                    await load();
                    setView({ kind: "file", path: "MEMORY.md" });
                    toast("Memory deleted");
                  }}
                >
                  <Icon icon={Delete02Icon} />
                </Button>
              )}
            </header>
            <div className="min-h-0 flex-1 overflow-y-auto">
              <div className="mx-auto max-w-[640px] px-6 pt-6 pb-16 sm:px-8">
                <DocEditor key={file.path} value={file.content} onChange={(md) => edit(file.path, md)} />
              </div>
            </div>
          </div>
        )
      )}
    </div>
  );
}
