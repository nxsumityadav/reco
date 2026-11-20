import type { ReactNode } from "react";
import { BrowserIcon, Clock01Icon, CourtHouseIcon, Mail01Icon, Megaphone01Icon, Tick02Icon } from "@hugeicons/core-free-icons";
import { siIndigo, siX } from "simple-icons";
import { Icon, type IconData } from "@/components/icon";
import { Play } from "@/components/in-view";
import "./bento.css";

// "What Reco does": five tiles, each a small story that plays once it scrolls
// into view and loops on a 10 second cycle, fading out before it restarts.
// Without JavaScript or with reduced motion, every tile shows its finished
// state: the email sent, the form submitted, the complaint filed.

function Tile({ icon, title, body, tone, className = "", children }: { icon: IconData; title: string; body: string; tone: "warm" | "cyan" | "violet"; className?: string; children: ReactNode }) {
  return (
    <Play className={`bx-tile ${className}`} threshold={0.45}>
      <div className="bx-stage" data-tone={tone}>
        <div className="bx-cycle">{children}</div>
      </div>
      <div className="flex items-start gap-3 px-6 pt-5 pb-6 sm:px-7">
        <Icon icon={icon} className="mt-0.5 size-5 text-accent" />
        <div>
          <h3 className="text-[17px] font-semibold tracking-[-0.01em]">{title}</h3>
          <p className="mt-1 text-[15px] leading-relaxed text-muted">{body}</p>
        </div>
      </div>
    </Play>
  );
}

function Sent({ ready, done, className = "" }: { ready: string; done: string; className?: string }) {
  return (
    <span className={`bx-btn ${className}`}>
      <span className="bx-btn__ready">{ready}</span>
      <span className="bx-btn__done">
        <Icon icon={Tick02Icon} className="size-4" strokeWidth={2.2} />
        {done}
      </span>
    </span>
  );
}

function EmailStory() {
  return (
    <div className="bx-card absolute top-7 left-1/2 w-[min(500px,86%)] -translate-x-1/2 p-5">
      <div className="bx-s1 flex items-center gap-2 text-[13px]">
        <span className="text-muted">To</span>
        <span className="rounded-full bg-sand px-2.5 py-1 font-medium">Amazon customer service</span>
      </div>
      <p className="bx-s2 mt-4 text-[15px] font-semibold">Refund for order 404-8812731, still pending</p>
      <div className="mt-2 grid gap-0.5 text-[14px] leading-relaxed text-ink-soft">
        <span className="bx-type bx-t3">Return picked up on 2 November.</span>
        <span className="bx-type bx-t4">Please credit ₹2,499 within 7 days.</span>
      </div>
      <div className="mt-4 flex items-center gap-3">
        <Sent ready="Approve and send" done="Sent" />
        <span className="bx-s6 text-[13px] text-muted">From your Gmail</span>
      </div>
    </div>
  );
}

function FollowUpStory() {
  const rows: [string, string][] = [
    ["Mon", "Emailed Flipkart"],
    ["Wed", "No reply, followed up"],
    ["Fri", "Escalated to grievance officer"],
  ];
  return (
    <div className="absolute inset-x-6 top-8 grid gap-2.5 sm:inset-x-8">
      <span className="bx-s1 inline-flex w-fit items-center gap-2 rounded-full bg-white/80 px-3 py-1.5 text-[12px] font-medium text-ink-soft">
        <span className="relative flex size-2">
          <span className="absolute inset-0 animate-ping rounded-full bg-ok/60" />
          <span className="relative size-2 rounded-full bg-ok" />
        </span>
        Watching for replies
      </span>
      {rows.map(([d, t], i) => (
        <div key={d} className={`bx-card bx-s${i + 2} flex items-center gap-3 px-4 py-3 text-[14px]`}>
          <span className="w-8 text-[12px] font-medium text-muted">{d}</span>
          <span className="text-ink-soft">{t}</span>
        </div>
      ))}
      <div className="bx-s6 bx-card flex items-center gap-3 !bg-ok-soft px-4 py-3 text-[14px] font-medium text-ok">
        <span className="w-8 text-[12px]">Sat</span>
        <span className="flex-1">Replacement approved</span>
        <Icon icon={Tick02Icon} className="size-4" strokeWidth={2.2} />
      </div>
    </div>
  );
}

function FormStory() {
  const fields: [string, string, number][] = [
    ["Company", "Flipkart Internet", 2],
    ["Order ID", "OD43281907", 3],
    ["Issue", "Paid, never delivered", 4],
  ];
  return (
    <div className="bx-card absolute top-7 left-1/2 w-[min(330px,86%)] -translate-x-1/2 overflow-hidden">
      <div className="flex items-center gap-1.5 bg-paper px-3.5 py-2.5">
        {["#ff5f57", "#febc2e", "#28c840"].map((c) => (
          <span key={c} className="size-2 rounded-full" style={{ background: c }} />
        ))}
        <span className="ml-2 flex-1 truncate rounded-md bg-white px-2 py-0.5 text-[11px] text-muted">consumerhelpline.gov.in</span>
      </div>
      <div className="grid gap-2 p-3.5">
        {fields.map(([k, v, n]) => (
          <div key={k} className={`bx-field bx-f${n} flex h-9 items-center gap-3 rounded-[10px] bg-sand/70 px-3 text-[13px]`}>
            <span className="w-16 flex-none text-[12px] text-muted">{k}</span>
            <span className={`bx-typew bx-w${n} font-medium`} style={{ ["--w" as string]: `${v.length * 0.62}em` }}>
              {v}
            </span>
            <span className={`bx-caret bx-c${n} -ml-3`} />
          </div>
        ))}
        <Sent ready="Submit complaint" done="Submitted" className="bx-submit mt-1.5 w-full" />
      </div>
    </div>
  );
}

function ComplaintStory() {
  return (
    <div className="absolute top-9 left-1/2 w-[min(300px,82%)] -translate-x-1/2">
      <div className="bx-card absolute inset-0 translate-x-3 translate-y-2 rotate-[5deg] opacity-70" />
      <div className="bx-card absolute inset-0 -translate-x-2 translate-y-1 -rotate-[4deg] opacity-85" />
      <div className="bx-card relative p-4">
        <div className="bx-s1 flex items-center gap-2 text-[13px] font-semibold">
          <Icon icon={CourtHouseIcon} className="size-4 text-ink-soft" />
          National Consumer Helpline
        </div>
        <div className="mt-3 grid gap-1.5 text-[13px]">
          <div className="bx-s2 flex justify-between">
            <span className="text-muted">Against</span>
            <span className="font-medium">Flipkart</span>
          </div>
          <div className="bx-s3 flex justify-between">
            <span className="text-muted">Evidence</span>
            <span className="font-medium">4 files</span>
          </div>
        </div>
        <div className="mt-3 flex items-center justify-between">
          <span className="bx-s4 text-[13px] text-muted">
            Docket <span className="font-medium text-ink tabular-nums">4821937</span>
          </span>
          <span className="bx-stamp">Filed</span>
        </div>
      </div>
    </div>
  );
}

function PostStory() {
  return (
    <div className="absolute inset-x-6 top-8 grid gap-2.5 sm:inset-x-8">
      <div className="bx-card bx-s1 p-4">
        <div className="flex items-center gap-2 text-[12px] text-muted">
          <svg viewBox="0 0 24 24" className="size-3.5 text-ink" fill="currentColor" aria-hidden>
            <path d={siX.path} />
          </svg>
          Your post, approved by you
        </div>
        <p className="mt-2 text-[13.5px] leading-relaxed">
          <span className="font-medium text-accent">@IndiGo6E</span> my refund for PNR X7K2LM is 21 days late, 3 emails unanswered.
        </p>
      </div>
      <div className="bx-card bx-s4 ml-6 p-4">
        <div className="flex items-center gap-2 text-[12px] font-medium">
          <span className="inline-flex size-5 items-center justify-center rounded-full bg-[#001b94] text-white">
            <svg viewBox="0 0 24 24" className="size-3" fill="currentColor" aria-hidden>
              <path d={siIndigo.path} />
            </svg>
          </span>
          IndiGo replied
        </div>
        <p className="mt-2 text-[13.5px] leading-relaxed text-ink-soft">Sorry about this. Your refund has been processed today.</p>
      </div>
    </div>
  );
}

export function Bento() {
  return (
    <div className="mt-14 grid gap-4 md:grid-cols-3">
      <Tile icon={Mail01Icon} title="Writes from your email" body="Your Gmail or Outlook, with the facts and rules that apply." tone="warm" className="md:col-span-2">
        <EmailStory />
      </Tile>
      <Tile icon={Clock01Icon} title="Follows up 24/7" body="Nudges on schedule so nothing goes cold." tone="cyan">
        <FollowUpStory />
      </Tile>
      <Tile icon={BrowserIcon} title="Fills forms for you" body="Brand portals and complaint sites." tone="violet">
        <FormStory />
      </Tile>
      <Tile icon={CourtHouseIcon} title="Files formal complaints" body="Consumer Helpline, RBI, IRDAI, AirSewa." tone="warm">
        <ComplaintStory />
      </Tile>
      <Tile icon={Megaphone01Icon} title="Goes public if ignored" body="Posts on X and LinkedIn, with your OK." tone="cyan">
        <PostStory />
      </Tile>
    </div>
  );
}
