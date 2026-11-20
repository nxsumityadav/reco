import {
  Brain02Icon,
  Delete02Icon,
  HelpCircleIcon,
  Tick02Icon,
  CheckListIcon,
  PauseIcon,
  PencilEdit02Icon,
  Refresh01Icon,
  PlayIcon,
  Settings01Icon,
  SidebarLeftIcon,
  UnfoldMoreIcon,
  UserCircleIcon,
  KeyboardIcon,
  Logout01Icon,
  MoreHorizontalIcon,
} from "@hugeicons/core-free-icons";
import { useCallback, useEffect, useState, type ReactNode } from "react";
import { NavLink, Outlet, useLocation, useNavigate } from "react-router";
import { toast } from "sonner";
import { Icon, type IconData } from "@/components/icon";
import { BrandLogo, Logo, StatusDot } from "@/components/reco";
import { useFullscreen } from "@/lib/use-fullscreen";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { RenameInput, useCaseActions } from "@/components/case-actions";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { openShortcuts, ShortcutsDialog, useAppShortcuts } from "@/lib/shortcuts";
import { markPausedBySignOut, signOut, useAuth } from "@/lib/auth";
import { KeychainBanner } from "@/components/keychain-banner";
import { ContextMenu, ContextMenuContent, ContextMenuItem, ContextMenuSeparator, ContextMenuTrigger } from "@/components/ui/context-menu";
import { useRunner, type CaseRow } from "@/lib/runner";
import { openExternal, SUPPORT_EMAIL } from "@/lib/native";
import { UpdateCard } from "@/components/update-card";
import { useStore } from "@/lib/store";
import { useUpdater } from "@/lib/updater";
import { useMedia } from "@/lib/use-media";
import { cn } from "@/lib/utils";

const isTauri = typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;

function NavItem({ to, icon, children, end }: { to: string; icon: IconData; children: ReactNode; end?: boolean }) {
  return (
    <NavLink
      to={to}
      end={end}
      className={({ isActive }) =>
        cn(
          "group/nav flex h-8 items-center gap-2.5 rounded-lg px-2.5 text-[13px] text-sidebar-foreground transition-colors",
          "hover:bg-sidebar-accent hover:text-sidebar-accent-foreground",
          isActive && "bg-sidebar-accent font-medium text-sidebar-accent-foreground",
        )
      }
    >
      {({ isActive }) => (
        <>
          <Icon icon={icon} className={cn("text-muted-foreground", isActive && "text-sidebar-accent-foreground")} />
          {children}
        </>
      )}
    </NavLink>
  );
}

export function AppLayout() {
  const narrow = useMedia("(max-width: 899px)");
  const [open, setOpen] = useState(!narrow);
  const location = useLocation();
  const navigate = useNavigate();
  const { state } = useRunner();

  // First launch (fresh data folder): run setup.
  useEffect(() => {
    if (state && !state.settings.onboarded) navigate("/welcome", { replace: true });
  }, [state, navigate]);

  // Like Claude: open = full sidebar; closed = no sidebar at all, just its button by the window
  // controls. Narrow windows: the sidebar slides over the content.
  useEffect(() => setOpen(!narrow), [narrow]);
  // Full screen hides the Mac window buttons, so nothing needs to make room for them.
  const full = useFullscreen();
  const buttons = isTauri && !full;
  useEffect(() => {
    if (narrow) setOpen(false);
  }, [location.pathname, narrow]);
  const toggleSidebar = useCallback(() => setOpen((o) => !o), []);
  useAppShortcuts({ toggleSidebar });

  return (
    <div className="flex h-svh overflow-hidden" style={{ ["--closed-pad" as string]: isTauri && !full ? "124px" : "56px" }}>
      {narrow && open && (
        <div className="fixed inset-0 z-30 bg-black/20 backdrop-blur-[1px] animate-in fade-in" onClick={() => setOpen(false)} />
      )}
      <aside
        className={cn(
          "app-sidebar z-40 flex flex-none flex-col overflow-hidden bg-sidebar transition-[width,transform] duration-200 ease-out",
          narrow ? "fixed inset-y-0 left-0 w-64 shadow-xl" : "relative",
          !narrow && (open ? "w-64" : "w-0"),
          narrow && !open && "-translate-x-full shadow-none",
        )}
      >
        <div className="flex h-full w-64 flex-col">
          <Sidebar onClose={() => setOpen(false)} windowButtons={buttons} />
        </div>
      </aside>

      <main
        data-sidebar={open ? "open" : "closed"}
        className="group/main relative flex min-w-0 flex-1 flex-col bg-background"
      >
        <div data-tauri-drag-region className="pointer-events-none absolute inset-x-0 top-0 z-10 h-12">
          {!open && (
            <Button
              variant="ghost"
              size="icon-sm"
              className={cn("pointer-events-auto absolute top-2.5 text-muted-foreground animate-in fade-in", buttons ? "left-[84px]" : "left-3")}
              onClick={() => setOpen(true)}
              aria-label="Show sidebar"
            >
              <Icon icon={SidebarLeftIcon} />
            </Button>
          )}
        </div>
        <KeychainBanner className="absolute top-14 left-1/2 z-20 w-[min(560px,90%)] -translate-x-1/2" />
        <div key={location.pathname.split("/").slice(0, 3).join("/")} className="flex min-h-0 flex-1 flex-col">
          <Outlet />
        </div>
      </main>
      <ShortcutsDialog />
    </div>
  );
}

function Sidebar({ onClose, windowButtons }: { onClose: () => void; windowButtons: boolean }) {
  const { state, error } = useRunner();
  const actions = useCaseActions();
  const pending = state?.approvals.length ?? 0;
  const cases = state?.cases ?? [];
  const active = cases.filter((c) => c.status !== "resolved");
  const resolved = cases.filter((c) => c.status === "resolved");
  const bulk = useBulkDelete(cases);

  return (
    <>
      <div data-tauri-drag-region className={cn("flex h-12 flex-none items-center gap-2 px-3", windowButtons && "pl-[84px]")}>
        {/* With the window buttons gone (full screen, browser), the top shows Reco's name. */}
        {!windowButtons && (
          <span data-tauri-drag-region className="flex min-w-0 flex-1 items-center gap-2 pl-1.5 animate-in fade-in">
            <Logo className="size-[22px]" />
            <span className="font-serif text-[17px] font-medium tracking-[-0.01em]">Reco</span>
          </span>
        )}
        <Button variant="ghost" size="icon-sm" className="text-muted-foreground" onClick={onClose} aria-label="Hide sidebar">
          <Icon icon={SidebarLeftIcon} />
        </Button>
      </div>

      <nav className="flex flex-col gap-0.5 px-2 pt-1">
        <NavItem to="/" end icon={PencilEdit02Icon}>
          New case
        </NavItem>
        <NavItem to="/approvals" icon={CheckListIcon}>
          <span className="flex-1">Approvals</span>
          {pending > 0 && <span className="size-1.5 rounded-full bg-primary" aria-label={`${pending} waiting`} />}
        </NavItem>
        <NavItem to="/memory" icon={Brain02Icon}>
          Memory
        </NavItem>
      </nav>

      <div className="mt-6 min-h-0 flex-1 overflow-y-auto px-2 pb-2">
        {error && <div className="mx-1 mb-4 rounded-xl bg-destructive/10 px-3 py-2.5 text-[12px] leading-relaxed text-destructive">{error}</div>}
        {cases.length > 0 && bulk.header}
        {active.length > 0 && bulk.selecting && <div className="px-2.5 pt-1 pb-1.5 text-[11px] font-medium text-muted-foreground">Open</div>}
        {active.map((c) => (bulk.selecting ? bulk.row(c) : <CaseLink key={c.id} c={c} actions={actions} />))}
        {resolved.length > 0 && <div className="mt-5 px-2.5 pb-1.5 text-[11px] font-medium text-muted-foreground">Resolved</div>}
        {resolved.map((c) => (bulk.selecting ? bulk.row(c) : <CaseLink key={c.id} c={c} actions={actions} />))}
        {!error && state && cases.length === 0 && <div className="px-2.5 py-2 text-[12px] leading-relaxed text-muted-foreground">Your cases will show up here.</div>}
      </div>
      {actions.deleteDialog}
      {bulk.dialog}

      <div className="flex-none p-2">
        <UpdateCard />
        <ProfileMenu />
      </div>
    </>
  );
}

function ProfileMenu({ compact }: { compact?: boolean }) {
  const { paused, setPaused } = useStore();
  const { state, api, refresh } = useRunner();
  const name = state?.settings.profile.name || "You";
  const initials = name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]!.toUpperCase()).join("") || "Y";
  const updater = useUpdater();
  const navigate = useNavigate();
  const [signingOut, setSigningOut] = useState(false);
  const accounts = !useAuth().disabled;
  return (
    <>
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          aria-label="Account"
          className={cn(
            "flex items-center gap-2.5 rounded-xl text-left transition-colors hover:bg-sidebar-accent aria-expanded:bg-sidebar-accent",
            compact ? "p-1" : "w-full px-2 py-2",
          )}
        >
          <span className="relative inline-flex size-8 flex-none items-center justify-center rounded-full bg-primary/12 text-[12px] font-semibold text-primary">
            {initials}
            <span
              className={cn(
                "absolute -right-px -bottom-px size-2.5 rounded-full ring-2 ring-sidebar",
                paused ? "bg-muted-foreground/60" : "bg-success",
              )}
              aria-label={paused ? "Agents paused" : "Agents running"}
            />
          </span>
          {!compact && (
            <>
              <span className="min-w-0 flex-1 leading-tight">
                <span className="block truncate text-[13px] font-medium">{name}</span>
                <span className="block truncate text-[11px] text-muted-foreground">{paused ? "Agents paused" : "On this Mac"}</span>
              </span>
              <Icon icon={UnfoldMoreIcon} className="size-3.5 text-muted-foreground" />
            </>
          )}
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent side={compact ? "right" : "top"} align={compact ? "end" : "start"} className="min-w-56">
        <DropdownMenuItem onSelect={() => navigate("/settings/profile")}>
          <Icon icon={UserCircleIcon} />
          Profile
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={() => navigate("/settings/general")}>
          <Icon icon={Settings01Icon} />
          Settings
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={() => setPaused(!paused)}>
          <Icon icon={paused ? PlayIcon : PauseIcon} />
          {paused ? "Resume all agents" : "Pause all agents"}
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={() => void openExternal(`mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent("Reco help")}`)}>
          <Icon icon={HelpCircleIcon} />
          Help and support
        </DropdownMenuItem>
        <DropdownMenuItem
          onSelect={async () => {
            try {
              const v = await updater.check(true);
              if (!v) toast("You're up to date", { description: `Reco ${updater.current}` });
              else toast(`Getting Reco ${v} ready`, { description: "It installs in the background. You'll see Restart when it's done." });
            } catch {
              toast.error("Couldn't check for updates");
            }
          }}
        >
          <Icon icon={Refresh01Icon} />
          Check for updates
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={openShortcuts}>
          <Icon icon={KeyboardIcon} />
          Keyboard shortcuts
          <span className="ml-auto text-[11px] text-muted-foreground">⌘/</span>
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={() => setSigningOut(true)}>
          <Icon icon={Logout01Icon} />
          Sign out
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
    <ConfirmDialog
      open={signingOut}
      title="Sign out of Reco?"
      body="Your agents pause until you sign back in. Your cases, files and keys stay on this Mac."
      confirm="Sign out"
      onConfirm={async () => {
        setPaused(true);
        if (accounts) {
          markPausedBySignOut();
          await signOut();
          return;
        }
        // No accounts in this build: back to setup instead.
        await api?.patchSettings({ onboarded: false });
        await refresh();
        navigate("/welcome", { replace: true });
      }}
      onClose={() => setSigningOut(false)}
    />
    </>
  );
}

function CaseLink({ c, actions }: { c: CaseRow; actions: ReturnType<typeof useCaseActions> }) {
  const active = useLocation().pathname === `/cases/${c.id}`;
  if (actions.renaming === c.id) {
    return (
      <div className="flex items-center gap-2.5 rounded-lg bg-sidebar-accent px-2 py-1.5">
        <BrandLogo name={c.brand || c.title} />
        <RenameInput initial={c.title} onDone={(v) => void actions.finishRename(c, v)} onCancel={actions.cancelRename} />
      </div>
    );
  }
  return (
    <ContextMenu>
      <ContextMenuTrigger asChild>
        <NavLink
          to={`/cases/${c.id}`}
          onDoubleClick={(e) => {
            e.preventDefault();
            actions.startRename(c.id);
          }}
          // The context-menu trigger merges className as a string, so pass a string, not a function.
          className={cn(
            "group/case flex items-center gap-2.5 rounded-lg px-2 py-1.5 text-[13px] transition-colors hover:bg-sidebar-accent data-[state=open]:bg-sidebar-accent",
            active && "bg-sidebar-accent font-medium",
            c.status === "resolved" && "text-muted-foreground",
          )}
        >
          <BrandLogo name={c.brand || c.title} className={cn(c.status === "resolved" && "opacity-70")} />
          <span className="min-w-0 flex-1 truncate">{c.title}</span>
          {/* One fixed slot: the status fades out and the menu button fades in, so nothing moves. */}
          <span className="relative -mr-1 flex size-6 flex-none items-center justify-center">
            <span className="flex items-center justify-center transition-opacity duration-150 group-hover/case:opacity-0 group-has-[[data-state=open]]/case:opacity-0">
              {c.paused ? (
                <Icon icon={PauseIcon} className="size-3 text-muted-foreground" />
              ) : c.status === "needs_you" ? (
                <span className="size-1.5 rounded-full bg-primary" aria-label="Needs you" />
              ) : c.running || c.status === "working" ? (
                <StatusDot status="working" />
              ) : null}
            </span>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <button
                  type="button"
                  aria-label={`More for ${c.title}`}
                  onClick={(e) => e.preventDefault()}
                  className="absolute inset-0 inline-flex items-center justify-center rounded-md text-muted-foreground opacity-0 transition-opacity duration-150 group-hover/case:opacity-100 hover:bg-background/70 hover:text-foreground focus-visible:opacity-100 data-[state=open]:opacity-100"
                >
                  <Icon icon={MoreHorizontalIcon} className="size-4" />
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="start" side="right" className="w-52" onClick={(e) => e.stopPropagation()}>
                <DropdownMenuItem onSelect={() => actions.startRename(c.id)}>
                  <Icon icon={PencilEdit02Icon} />
                  Rename
                </DropdownMenuItem>
                <DropdownMenuItem onSelect={() => void actions.togglePause(c)}>
                  <Icon icon={c.paused ? PlayIcon : PauseIcon} />
                  {c.paused ? "Resume" : "Pause"}
                </DropdownMenuItem>
                <DropdownMenuItem onSelect={() => void actions.toggleResolved(c)}>
                  <Icon icon={Tick02Icon} />
                  {c.status === "resolved" ? "Reopen" : "Mark as resolved"}
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem variant="destructive" onSelect={() => actions.askDelete(c)}>
                  <Icon icon={Delete02Icon} />
                  Delete
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </span>
        </NavLink>
      </ContextMenuTrigger>
      <ContextMenuContent className="w-52">
        <ContextMenuItem onSelect={() => actions.startRename(c.id)}>
          <Icon icon={PencilEdit02Icon} />
          Rename
        </ContextMenuItem>
        <ContextMenuItem onSelect={() => void actions.togglePause(c)}>
          <Icon icon={c.paused ? PlayIcon : PauseIcon} />
          {c.paused ? "Resume" : "Pause"}
        </ContextMenuItem>
        <ContextMenuItem onSelect={() => void actions.toggleResolved(c)}>
          <Icon icon={Tick02Icon} />
          {c.status === "resolved" ? "Reopen" : "Mark as resolved"}
        </ContextMenuItem>
        <ContextMenuSeparator />
        <ContextMenuItem variant="destructive" onSelect={() => actions.askDelete(c)}>
          <Icon icon={Delete02Icon} />
          Delete
        </ContextMenuItem>
      </ContextMenuContent>
    </ContextMenu>
  );
}

/**
 * Delete several cases at once: the trash icon on the "Cases" heading (shown on hover) switches the
 * list to checkboxes; Delete asks for confirmation first.
 */
function useBulkDelete(cases: CaseRow[]) {
  const { api, refresh } = useRunner();
  const navigate = useNavigate();
  const location = useLocation();
  const [selecting, setSelecting] = useState(false);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [confirming, setConfirming] = useState(false);
  const stop = () => {
    setSelecting(false);
    setPicked(new Set());
  };
  const toggle = (id: string) => setPicked((p) => {
    const n = new Set(p);
    if (n.has(id)) n.delete(id);
    else n.add(id);
    return n;
  });

  const header = selecting ? (
    <div className="flex items-center gap-1 px-1 pb-1.5">
      {picked.size ? (
        <span className="px-1.5 py-1 text-[11px] font-medium text-foreground tabular-nums">{picked.size} selected</span>
      ) : (
        <button type="button" onClick={() => setPicked(new Set(cases.map((c) => c.id)))} className="rounded-md px-1.5 py-1 text-[11px] font-medium text-muted-foreground hover:text-foreground">
          Select all
        </button>
      )}
      <span className="flex-1" />
      <button type="button" onClick={stop} className="rounded-md px-1.5 py-1 text-[11px] font-medium text-muted-foreground hover:text-foreground">
        Cancel
      </button>
      <button
        type="button"
        disabled={!picked.size}
        onClick={() => setConfirming(true)}
        className="rounded-md bg-destructive/12 px-2 py-1 text-[11px] font-medium text-destructive transition-opacity hover:bg-destructive/20 disabled:opacity-40"
      >
        Delete
      </button>
    </div>
  ) : (
    <div className="group/head flex items-center px-2.5 pb-1.5">
      <span className="flex-1 text-[11px] font-medium text-muted-foreground">Cases</span>
      <button
        type="button"
        aria-label="Delete cases"
        title="Delete cases"
        onClick={() => setSelecting(true)}
        className="-mr-1 inline-flex size-5 items-center justify-center rounded-md text-muted-foreground opacity-0 transition-opacity group-hover/head:opacity-100 hover:bg-sidebar-accent hover:text-foreground focus-visible:opacity-100"
      >
        <Icon icon={Delete02Icon} className="size-3.5" />
      </button>
    </div>
  );

  const row = (c: CaseRow) => {
    const on = picked.has(c.id);
    return (
      <button key={c.id} type="button" onClick={() => toggle(c.id)} className={cn("flex w-full items-center gap-2.5 rounded-lg px-2 py-1.5 text-left text-[13px] transition-colors hover:bg-sidebar-accent", on && "bg-sidebar-accent")}>
        <span className={cn("inline-flex size-4 flex-none items-center justify-center rounded-[5px] transition-colors", on ? "bg-primary text-primary-foreground" : "shadow-[inset_0_0_0_1.5px_color-mix(in_oklch,var(--foreground)_30%,transparent)]")}>
          {on && <Icon icon={Tick02Icon} className="size-3" strokeWidth={2.6} />}
        </span>
        <BrandLogo name={c.brand || c.title} />
        <span className="min-w-0 flex-1 truncate">{c.title}</span>
      </button>
    );
  };

  const dialog = (
    <ConfirmDialog
      open={confirming}
      title={`Delete ${picked.size} ${picked.size === 1 ? "case" : "cases"}?`}
      body="Their messages, plans and files are removed from this Mac. This can't be undone."
      confirm="Delete"
      destructive
      onClose={() => setConfirming(false)}
      onConfirm={async () => {
        const ids = [...picked];
        for (const id of ids) await api?.deleteCase(id);
        if (ids.some((id) => location.pathname === `/cases/${id}`)) navigate("/");
        setConfirming(false);
        stop();
        await refresh();
        toast(`Deleted ${ids.length} ${ids.length === 1 ? "case" : "cases"}`);
      }}
    />
  );

  return { selecting, header, row, dialog };
}
