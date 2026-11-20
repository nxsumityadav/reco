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
} from "@hugeicons/core-free-icons";
import { useEffect, useState, type ReactNode } from "react";
import { NavLink, Outlet, useLocation, useNavigate } from "react-router";
import { toast } from "sonner";
import { Icon, type IconData } from "@/components/icon";
import { BrandLogo, Logo, StatusDot } from "@/components/reco";
import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { RenameInput, useCaseActions } from "@/components/case-actions";
import { KeychainBanner } from "@/components/keychain-banner";
import { ContextMenu, ContextMenuContent, ContextMenuItem, ContextMenuSeparator, ContextMenuTrigger } from "@/components/ui/context-menu";
import { useRunner, type CaseRow } from "@/lib/runner";
import { openExternal, SUPPORT_EMAIL } from "@/lib/native";
import { UpdateCard, UpdateDot } from "@/components/update-card";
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

  // Wide: open = full sidebar, closed = icon rail. Narrow: the sidebar slides over the content.
  useEffect(() => setOpen(!narrow), [narrow]);
  useEffect(() => {
    if (narrow) setOpen(false);
  }, [location.pathname, narrow]);

  const rail = !narrow && !open;

  return (
    <div className="flex h-svh overflow-hidden">
      {narrow && open && (
        <div className="fixed inset-0 z-30 bg-black/20 backdrop-blur-[1px] animate-in fade-in" onClick={() => setOpen(false)} />
      )}
      <aside
        className={cn(
          "app-sidebar z-40 flex flex-none flex-col overflow-hidden bg-sidebar transition-[width,transform] duration-200 ease-out",
          narrow ? "fixed inset-y-0 left-0 w-64 shadow-xl" : "relative",
          !narrow && (open ? "w-64" : isTauri ? "w-[76px]" : "w-14"),
          narrow && !open && "-translate-x-full shadow-none",
        )}
      >
        {rail ? <IconRail onOpen={() => setOpen(true)} /> : <Sidebar onClose={() => setOpen(false)} />}
      </aside>

      <main
        data-sidebar={narrow && !open ? "closed" : "open"}
        className="group/main relative flex min-w-0 flex-1 flex-col bg-background"
      >
        <div data-tauri-drag-region className="pointer-events-none absolute inset-x-0 top-0 z-10 h-12">
          {narrow && !open && (
            <Button
              variant="ghost"
              size="icon-sm"
              className={cn("pointer-events-auto absolute top-2.5 text-muted-foreground", isTauri ? "left-[84px]" : "left-3")}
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
    </div>
  );
}

function RailLink({ to, icon, label, end, badge }: { to: string; icon: IconData; label: string; end?: boolean; badge?: number }) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <NavLink
          to={to}
          end={end}
          aria-label={label}
          className={({ isActive }) =>
            cn(
              "relative inline-flex size-9 items-center justify-center rounded-xl text-muted-foreground transition-colors hover:bg-sidebar-accent hover:text-foreground",
              isActive && "bg-sidebar-accent text-foreground",
            )
          }
        >
          <Icon icon={icon} className="size-[18px]" />
          {!!badge && (
            <span className="absolute top-0.5 right-0.5 min-w-4 rounded-full bg-primary px-1 text-center text-[9px] leading-4 font-semibold text-primary-foreground ring-2 ring-sidebar">
              {badge}
            </span>
          )}
        </NavLink>
      </TooltipTrigger>
      <TooltipContent side="right">{label}</TooltipContent>
    </Tooltip>
  );
}

function IconRail({ onOpen }: { onOpen: () => void }) {
  const { state } = useRunner();
  const pending = state?.approvals.length ?? 0;
  return (
    <div className="flex h-full flex-col items-center gap-1 pb-3">
      {isTauri && <div data-tauri-drag-region className="h-10 w-full flex-none" />}
      <Tooltip>
        <TooltipTrigger asChild>
          <button
            type="button"
            onClick={onOpen}
            aria-label="Open sidebar"
            className="group/logo relative mt-1.5 mb-2 inline-flex size-9 items-center justify-center rounded-xl text-muted-foreground transition-colors hover:bg-sidebar-accent hover:text-foreground"
          >
            <Logo className="size-6 transition-opacity duration-150 group-hover/logo:opacity-0" />
            <Icon icon={SidebarLeftIcon} className="absolute size-[18px] opacity-0 transition-opacity duration-150 group-hover/logo:opacity-100" />
          </button>
        </TooltipTrigger>
        <TooltipContent side="right">Open sidebar</TooltipContent>
      </Tooltip>
      <RailLink to="/" end icon={PencilEdit02Icon} label="New case" />
      <RailLink to="/approvals" icon={CheckListIcon} label="Approvals" badge={pending} />
      <RailLink to="/memory" icon={Brain02Icon} label="Memory" />
      <div className="mt-auto flex flex-col items-center">
        <UpdateDot />
        <ProfileMenu compact />
      </div>
    </div>
  );
}

function Sidebar({ onClose }: { onClose: () => void }) {
  const { state, error } = useRunner();
  const actions = useCaseActions();
  const pending = state?.approvals.length ?? 0;
  const cases = state?.cases ?? [];
  const active = cases.filter((c) => c.status !== "resolved");
  const resolved = cases.filter((c) => c.status === "resolved");

  return (
    <>
      <div data-tauri-drag-region className={cn("flex h-12 flex-none items-center gap-2 px-3", isTauri && "pl-[90px]")}>
        <Logo className="pointer-events-none size-[22px]" />
        <span data-tauri-drag-region className="font-serif text-[17px] font-semibold tracking-tight">Reco</span>
        <Button variant="ghost" size="icon-sm" className="ml-auto text-muted-foreground" onClick={onClose} aria-label="Hide sidebar">
          <Icon icon={SidebarLeftIcon} />
        </Button>
      </div>

      <nav className="flex flex-col gap-0.5 px-2 pt-1">
        <NavItem to="/" end icon={PencilEdit02Icon}>
          New case
        </NavItem>
        <NavItem to="/approvals" icon={CheckListIcon}>
          <span className="flex-1">Approvals</span>
          {pending > 0 && (
            <span className="min-w-[18px] rounded-full bg-primary px-1.5 text-center text-[11px] leading-[18px] font-semibold tabular-nums text-primary-foreground">
              {pending}
            </span>
          )}
        </NavItem>
        <NavItem to="/memory" icon={Brain02Icon}>
          Memory
        </NavItem>
      </nav>

      <div className="mt-6 min-h-0 flex-1 overflow-y-auto px-2 pb-2">
        {error && <div className="mx-1 mb-4 rounded-xl bg-destructive/10 px-3 py-2.5 text-[12px] leading-relaxed text-destructive">{error}</div>}
        {active.length > 0 && <div className="px-2.5 pb-1.5 text-[11px] font-medium text-muted-foreground">Cases</div>}
        {active.map((c) => (
          <CaseLink key={c.id} c={c} actions={actions} />
        ))}
        {resolved.length > 0 && <div className="mt-5 px-2.5 pb-1.5 text-[11px] font-medium text-muted-foreground">Resolved</div>}
        {resolved.map((c) => (
          <CaseLink key={c.id} c={c} actions={actions} />
        ))}
        {!error && state && cases.length === 0 && <div className="px-2.5 py-2 text-[12px] leading-relaxed text-muted-foreground">Your cases will show up here.</div>}
      </div>
      {actions.deleteDialog}

      <div className="flex-none p-2">
        <UpdateCard />
        <ProfileMenu />
      </div>
    </>
  );
}

function ProfileMenu({ compact }: { compact?: boolean }) {
  const { paused, setPaused } = useStore();
  const { state } = useRunner();
  const name = state?.settings.profile.name || "You";
  const initials = name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]!.toUpperCase()).join("") || "Y";
  const updater = useUpdater();
  const navigate = useNavigate();
  return (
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

      </DropdownMenuContent>
    </DropdownMenu>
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
            "flex items-center gap-2.5 rounded-lg px-2 py-1.5 text-[13px] transition-colors hover:bg-sidebar-accent data-[state=open]:bg-sidebar-accent",
            active && "bg-sidebar-accent font-medium",
            c.status === "resolved" && "text-muted-foreground",
          )}
        >
          <BrandLogo name={c.brand || c.title} className={cn(c.status === "resolved" && "opacity-70")} />
          <span className="min-w-0 flex-1 truncate">{c.title}</span>
          {c.paused ? (
            <Icon icon={PauseIcon} className="size-3 text-muted-foreground" />
          ) : c.status === "needs_you" ? (
            <span className="size-1.5 flex-none rounded-full bg-primary" aria-label="Needs you" />
          ) : c.running || c.status === "working" ? (
            <StatusDot status="working" />
          ) : null}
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
