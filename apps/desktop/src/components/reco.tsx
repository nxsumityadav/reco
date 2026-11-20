import {
  BrowserIcon,
  CancelCircleIcon,
  CourtHouseIcon,
  Exchange01Icon,
  Linkedin01Icon,
  Mail01Icon,
  NewTwitterIcon,
  RedditIcon,
  ReturnRequestIcon,
  Shield01Icon,
} from "@hugeicons/core-free-icons";
import { useState } from "react";
import { Icon, type IconData } from "@/components/icon";
import type { CaseStatus, Channel, Kind } from "@/lib/runner";
import { cn } from "@/lib/utils";

// Bundled logos, matched loosely so "Amazon India", "amazon.in" and "Amazon" all find one.
const brandIds: [RegExp, string][] = [
  [/flipkart/, "flipkart"],
  [/amazon/, "amazon"],
  [/cult\.?fit|cultfit/, "cultfit"],
  [/croma/, "croma"],
];
const logoFor = (name?: string) => {
  const n = (name ?? "").toLowerCase();
  return brandIds.find(([re]) => re.test(n))?.[1];
};

/** A company's real mark (bundled favicon), on a white tile so every mark reads the same in dark mode. */
const tints = ["#E8EEFF", "#FFF1E6", "#E9F7EF", "#FCE8F1", "#EEF2F5", "#FFF8DB", "#EAF4FF", "#F1ECFF"];
const inks = ["#3B47C9", "#B5541B", "#227A4B", "#A8326A", "#47586A", "#8A6A00", "#1F6FB8", "#5B3FC4"];

/**
 * A company's real mark (bundled favicon) on a white tile. Brands without one get their
 * initials on a soft tint picked from the name, so the same brand always looks the same.
 */
export function BrandLogo({ id, name, className }: { id?: string; name?: string; className?: string }) {
  const key = id ?? logoFor(name);
  const [failed, setFailed] = useState(false);
  const label = name ?? id ?? "?";
  const h = [...label].reduce((a, ch) => (a * 31 + ch.charCodeAt(0)) >>> 0, 7) % tints.length;
  const initials = label
    .replace(/[^A-Za-z0-9 ]/g, " ")
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]!.toUpperCase())
    .join("");

  if (!key || failed) {
    return (
      <span
        aria-hidden
        style={{ background: tints[h], color: inks[h] }}
        className={cn("inline-flex size-5 flex-none items-center justify-center rounded-[6px] text-[9px] font-semibold tracking-tight [container-type:size]", className)}
      >
        <span className="text-[max(9px,40cqh)] leading-none">{initials}</span>
      </span>
    );
  }
  return (
    <span className={cn("inline-flex size-5 flex-none items-center justify-center overflow-hidden rounded-[6px] bg-white ring-1 ring-black/5", className)}>
      <img src={`/logos/${key}.png`} alt="" className="size-[72%] object-contain" draggable={false} onError={() => setFailed(true)} />
    </span>
  );
}

/** The maker's mark for a model id ("deepseekv4.1-flash" → DeepSeek, "glm5.3" → Z.ai), else the provider's. */
export function modelMaker(provider: string, model: string): string | undefined {
  const m = model.toLowerCase();
  const found = (
    [
      [/deepseek/, "deepseek"],
      [/glm|zhipu|z-ai/, "zai"],
      [/gemma|gemini/, "gemini"],
      [/claude/, "anthropic"],
      [/^(gpt|o\d|chatgpt)/, "openai"],
      [/mistral|mixtral|codestral/, "mistral"],
      [/sarvam/, "sarvam"],
    ] as [RegExp, string][]
  ).find(([re]) => re.test(m))?.[1];
  return found ?? (provider === "custom" ? undefined : provider);
}

export function Logo({ className }: { className?: string }) {
  return <img src="/logo.svg" alt="Reco" className={cn("size-6 flex-none select-none", className)} draggable={false} />;
}

export const channelIcon: Record<Channel, IconData> = {
  email: Mail01Icon,
  x: NewTwitterIcon,
  linkedin: Linkedin01Icon,
  reddit: RedditIcon,
  browser: BrowserIcon,
  other: CourtHouseIcon,
};

export function ChannelIcon({ channel, className }: { channel: Channel; className?: string }) {
  return <Icon icon={channelIcon[channel]} className={cn("size-3.5", className)} />;
}

export const channelLabel: Record<Channel, string> = {
  email: "Email",
  x: "X",
  linkedin: "LinkedIn",
  reddit: "Reddit",
  browser: "Browser",
  other: "Action",
};

const kindIcon: Record<Kind, IconData> = {
  Warranty: Shield01Icon,
  Refund: ReturnRequestIcon,
  Cancellation: CancelCircleIcon,
  Replacement: Exchange01Icon,
  Other: CourtHouseIcon,
};

export function KindTile({ kind, className }: { kind: Kind; className?: string }) {
  return (
    <span
      className={cn(
        "inline-flex size-9 flex-none items-center justify-center rounded-[10px] bg-secondary text-secondary-foreground",
        className,
      )}
    >
      <Icon icon={kindIcon[kind]} className="size-[18px]" />
    </span>
  );
}

const statusMeta: Record<CaseStatus, { label: string; dot: string; text: string }> = {
  needs_you: { label: "Needs you", dot: "bg-primary", text: "text-primary" },
  working: { label: "Working", dot: "bg-warning", text: "text-foreground" },
  waiting: { label: "Waiting on brand", dot: "bg-muted-foreground/60", text: "text-muted-foreground" },
  resolved: { label: "Resolved", dot: "bg-success", text: "text-success" },
};

export function StatusDot({ status, className }: { status: CaseStatus; className?: string }) {
  return (
    <span className={cn("relative inline-flex size-1.5 flex-none rounded-full", statusMeta[status].dot, className)}>
      {status === "working" && <span className="absolute inset-0 animate-ping rounded-full bg-warning opacity-60" />}
    </span>
  );
}

export function StatusLabel({ status, brand }: { status: CaseStatus; brand?: string }) {
  const label =
    status === "needs_you" ? "Needs you" : status === "working" ? "Working" : status === "waiting" ? (brand ? `Waiting on ${brand}` : "Waiting") : "Resolved";
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[12px] font-medium whitespace-nowrap",
        status === "needs_you" && "bg-primary/10 text-primary",
        status === "working" && "bg-warning/12 text-foreground",
        status === "waiting" && "bg-secondary text-muted-foreground",
        status === "resolved" && "bg-success/12 text-success",
      )}
    >
      <StatusDot status={status} />
      {label}
    </span>
  );
}

/** Page title used by Approvals, Settings and other full pages. */
export function PageTitle({ children, description }: { children: React.ReactNode; description?: React.ReactNode }) {
  return (
    <div>
      <div className="font-serif text-[28px] leading-tight font-medium tracking-[-0.01em]">{children}</div>
      {description && <div className="mt-1.5 text-[14px] leading-relaxed text-muted-foreground">{description}</div>}
    </div>
  );
}
