import {
  AiBrain01Icon,
  FavouriteIcon,
  Analytics01Icon,
  Plug01Icon,
  Settings01Icon,
  SecurityLockIcon,
  UserCircleIcon,
} from "@hugeicons/core-free-icons";
import { NavLink, Outlet } from "react-router";
import { Icon, type IconData } from "@/components/icon";
import { cn } from "@/lib/utils";

const sections: { to: string; label: string; icon: IconData }[] = [
  { to: "general", label: "General", icon: Settings01Icon },
  { to: "profile", label: "Profile", icon: UserCircleIcon },
  { to: "models", label: "Models", icon: AiBrain01Icon },
  { to: "connectors", label: "Connectors", icon: Plug01Icon },
  { to: "usage", label: "Usage", icon: Analytics01Icon },
  { to: "privacy", label: "Privacy", icon: SecurityLockIcon },
  { to: "support", label: "Support Reco", icon: FavouriteIcon },
];

export function SettingsLayout() {
  return (
    <div className="flex min-h-0 flex-1 flex-col md:flex-row">
      <nav
        className={cn(
          "flex flex-none gap-1 overflow-x-auto px-4 pt-14 pb-3",
          "md:w-56 md:flex-col md:overflow-visible md:px-3 md:pt-16",
        )}
      >
        <div className="hidden px-2.5 pb-3 font-serif text-[22px] font-medium tracking-[-0.01em] md:block">Settings</div>
        {sections.map((s) => (
          <NavLink
            key={s.to}
            to={`/settings/${s.to}`}
            className={({ isActive }) =>
              cn(
                "flex h-8 flex-none items-center gap-2.5 rounded-lg px-2.5 text-[13px] whitespace-nowrap text-muted-foreground transition-colors hover:bg-accent hover:text-foreground",
                isActive && "bg-accent font-medium text-foreground",
              )
            }
          >
            <Icon icon={s.icon} />
            {s.label}
          </NavLink>
        ))}
      </nav>
      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto max-w-[680px] px-5 pt-8 pb-20 sm:px-8 md:pt-16">
          <Outlet />
        </div>
      </div>
    </div>
  );
}

export function SettingsHeader({ title, description, action }: { title: string; description?: string; action?: React.ReactNode }) {
  return (
    <div className="mb-8 flex items-center gap-4">
      <div className="min-w-0 flex-1">
        <div className="font-serif text-[26px] leading-tight font-medium tracking-[-0.01em]">{title}</div>
        {description && <p className="mt-1.5 text-[14px] leading-relaxed text-muted-foreground">{description}</p>}
      </div>
      {action}
    </div>
  );
}

export function Section({ title, description, children }: { title?: string; description?: string; children: React.ReactNode }) {
  return (
    <section className="grid gap-4 pb-10 last:pb-0">
      {title && (
        <div>
          <div className="text-[15px] font-medium">{title}</div>
          {description && <p className="mt-1 text-[13px] leading-relaxed text-muted-foreground">{description}</p>}
        </div>
      )}
      {children}
    </section>
  );
}

export function Row({ label, hint, control }: { label: string; hint?: string; control: React.ReactNode }) {
  return (
    <div className="flex items-center gap-4">
      <div className="min-w-0 flex-1">
        <div className="text-[14px]">{label}</div>
        {hint && <div className="mt-0.5 text-xs leading-relaxed text-muted-foreground">{hint}</div>}
      </div>
      {control}
    </div>
  );
}
