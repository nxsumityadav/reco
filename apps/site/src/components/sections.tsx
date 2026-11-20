import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Agreement01Icon, AlertDiamondIcon, Call02Icon, Key01Icon, JusticeScale01Icon, Money03Icon, Route01Icon, SlidersHorizontalIcon, StarOffIcon, UnavailableIcon, UserAdd01Icon, UserBlock01Icon, Clock01Icon, SquareLock02Icon, CourtHouseIcon, CustomerService01Icon, Mail01Icon, Megaphone01Icon, MoneyReceive01Icon, Search01Icon, Tick02Icon, UserShield01Icon } from "@hugeicons/core-free-icons";
import { Icon, type IconData } from "@/components/icon";
import { siX } from "simple-icons";
import { Play, useInView } from "@/components/in-view";
import { EyebrowChip, SectionHead } from "@/components/ui";
import "./bento.css";
import "./sections.css";

/* ---------------------------------------------------------------------------
   How it works: three steps, then the ladder Reco climbs until it's sorted.
--------------------------------------------------------------------------- */

export const HOME_STEPS = [
  { title: "Tell it once", body: "One line is enough. Reco finds the order in your email." },
  { title: "Approve the plan", body: "Who to contact, in what order. You say yes." },
  { title: "It sees it through", body: "It follows up and escalates until it's fixed." },
];

const LADDER: { icon: IconData; name: string }[] = [
  { icon: CustomerService01Icon, name: "Brand support" },
  { icon: UserShield01Icon, name: "Grievance officer" },
  { icon: Megaphone01Icon, name: "Public post" },
  { icon: Call02Icon, name: "Consumer Helpline" },
  { icon: CourtHouseIcon, name: "Consumer court" },
];

/** A staircase: Reco's mark hops up step by step and stops on the third,
 *  "Sorted". The last two steps stay faint: it only climbs as far as needed. */
function Ladder() {
  return (
    <Play className="mt-4 rounded-[32px] bg-white px-5 pt-8 pb-6 shadow-[0_0_0_1px_rgb(31_29_26/0.05)] sm:px-10 sm:pt-10 sm:pb-8" threshold={0.4}>
      <h3 className="heading text-[24px] sm:text-[28px]">The ladder it climbs</h3>
      <div className="st-body mt-6">
        <ol className="st-steps">
          {LADDER.map((r, i) => (
            <li key={r.name} className={`st-step st-s${i + 1}`}>
              <span className="st-icon">
                <Icon icon={r.icon} className="size-[18px]" />
              </span>
              <span className="st-name">{r.name}</span>
            </li>
          ))}
        </ol>
        <span aria-hidden className="st-marker">
          <img src="/logo.svg" alt="" width={34} height={34} draggable={false} />
        </span>
        <span className="st-sorted">
          <Icon icon={Tick02Icon} className="size-3.5" strokeWidth={2.6} />
          Sorted
        </span>
      </div>
    </Play>
  );
}

export function HowItWorks() {
  return (
    <section id="how" className="mx-auto max-w-6xl px-5 pt-28 sm:px-8">
      <SectionHead center icon={Route01Icon} eyebrow="How it works" title="Describe it once. Reco keeps at it" />
      <ol className="mt-14 grid gap-4 sm:grid-cols-3">
        {HOME_STEPS.map((s, i) => (
          <li key={s.title} className="rounded-[28px] bg-white p-7 shadow-[0_0_0_1px_rgb(31_29_26/0.05)] sm:p-8">
            <span className="inline-flex size-9 items-center justify-center rounded-full bg-gradient-to-br from-[#fff1e4] via-[#efeaff] to-[#e2f4fa] text-[15px] font-semibold text-accent shadow-[inset_0_0_0_1px_rgb(80_72_229/0.12)]">
              {i + 1}
            </span>
            <h3 className="mt-6 text-[19px] font-semibold tracking-[-0.01em]">{s.title}</h3>
            <p className="mt-2 text-[15px] leading-relaxed text-muted">{s.body}</p>
          </li>
        ))}
      </ol>
      <Ladder />
    </section>
  );
}

/* ---------------------------------------------------------------------------
   Backed by the law: three researchers at once, then a judgment checked
   against the court's copy and stamped Verified. Loops on a 9s cycle.
--------------------------------------------------------------------------- */

const RESEARCH: { icon: IconData; title: string; result: string }[] = [
  { icon: Search01Icon, title: "Brand policy", result: "1 year warranty, repair or replace" },
  { icon: CourtHouseIcon, title: "Case law", result: "3 judgments found, all verified" },
  { icon: Mail01Icon, title: "Your email", result: "Invoice and 2 support replies" },
];

const LAW_POINTS = [
  "Supreme Court, High Courts and consumer commissions",
  "Every judgment checked against the court's own copy",
  "Only verified judgments go into your letter",
  "Researches in parallel, and you can watch",
];

export function LawSection() {
  return (
    <section className="mx-auto max-w-6xl px-5 pt-28 sm:px-8">
      <div className="grid items-center gap-12 lg:grid-cols-[1fr_1.1fr] lg:gap-16">
        <div className="grid content-start gap-5">
          <EyebrowChip icon={JusticeScale01Icon}>Backed by the law</EyebrowChip>
          <h2 className="heading text-[36px] sm:text-[52px]">Cites only verified law</h2>
          <ul className="mt-2 grid gap-3.5">
            {LAW_POINTS.map((t) => (
              <li key={t} className="flex items-start gap-3 text-[16px] leading-snug text-ink-soft">
                <span className="mt-px inline-flex size-[22px] flex-none items-center justify-center rounded-full bg-ok-soft text-ok">
                  <Icon icon={Tick02Icon} className="size-3.5" strokeWidth={2.6} />
                </span>
                {t}
              </li>
            ))}
          </ul>
        </div>

        <Play className="relative overflow-hidden rounded-[32px]" threshold={0.4}>
          <div aria-hidden className="law-sky" />
          <div className="relative grid gap-2.5 p-4 sm:p-6">
            {RESEARCH.map((r, i) => (
              <div key={r.title} className={`law-row law-r${i + 1} bx-card flex items-center gap-3 px-4 py-3.5`}>
                <span className="inline-flex size-9 flex-none items-center justify-center rounded-xl bg-sand">
                  <Icon icon={r.icon} className="size-[18px] text-ink-soft" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-[14px] font-semibold">{r.title}</span>
                  <span className="law-result block text-[13px] text-muted">{r.result}</span>
                </span>
                <span className="relative inline-flex size-6 flex-none items-center justify-center">
                  <span className="law-spin" />
                  <span className="law-check inline-flex size-6 items-center justify-center rounded-full bg-ok text-white">
                    <Icon icon={Tick02Icon} className="size-3.5" strokeWidth={2.6} />
                  </span>
                </span>
              </div>
            ))}
            <figure className="law-cite bx-card relative mt-2 overflow-hidden p-5">
              <span aria-hidden className="law-scan" />
              <figcaption className="flex items-center justify-between gap-3 text-[12px] font-medium text-muted">
                Supreme Court of India, 1993
                <span className="law-stamp inline-flex items-center gap-1 rounded-full bg-ok-soft px-2 py-0.5 text-ok">
                  <Icon icon={Tick02Icon} className="size-3" strokeWidth={2.6} />
                  Verified
                </span>
              </figcaption>
              <p className="mt-2 text-[15px] font-semibold">Lucknow Development Authority v. M.K. Gupta</p>
              <p className="mt-1 text-[14px] leading-relaxed text-ink-soft">
                Consumers can be compensated for harassment and mental agony, not just the money lost.
              </p>
            </figure>
          </div>
        </Play>
      </div>
    </section>
  );
}

/* ---------------------------------------------------------------------------
   You stay in control: three modes, what always waits, what it refuses.
--------------------------------------------------------------------------- */

const MODES = [
  { name: "Ask first", line: "Every message waits for your OK.", status: ["wait", "wait", "wait"] },
  { name: "Auto for private emails", line: "Private emails go out on their own. Public posts wait.", status: ["sent", "wait", "wait"] },
  { name: "Full auto", line: "Reco works the plan and keeps you posted.", status: ["sent", "posted", "wait"] },
] as const;

type Mark = { kind: "img"; src: string } | { kind: "x" } | { kind: "icon"; icon: IconData };
const OUTBOX: { mark: Mark; title: string; to: string; locked?: boolean }[] = [
  { mark: { kind: "img", src: "/logos/gmail.svg" }, title: "Email Flipkart support", to: "Asks for a replacement within 7 days" },
  { mark: { kind: "x" }, title: "Post on X", to: "Tags @Flipkart_Support with the timeline" },
  { mark: { kind: "icon", icon: MoneyReceive01Icon }, title: "Accept ₹5,000 settlement", to: "Offered by Flipkart", locked: true },
];

function MarkTile({ mark }: { mark: Mark }) {
  return (
    <span className="inline-flex size-10 flex-none items-center justify-center rounded-[12px] bg-white shadow-[0_0_0_1px_rgb(31_29_26/0.07)]">
      {mark.kind === "img" && <img src={mark.src} alt="" width={20} height={20} className="size-5" />}
      {mark.kind === "x" && (
        <svg viewBox="0 0 24 24" className="size-[17px]" fill="currentColor" aria-hidden>
          <path d={siX.path} />
        </svg>
      )}
      {mark.kind === "icon" && <Icon icon={mark.icon} className="size-5 text-ink-soft" />}
    </span>
  );
}

const GUARDS: { title: string; sub: string; icon: IconData; tile: string; chip: string; items: [IconData, string][] }[] = [
  {
    title: "Always asks you first",
    sub: "In every mode",
    icon: SquareLock02Icon,
    tile: "bg-[#eeecff] text-accent",
    chip: "bg-[#f4f3ff] text-[#3f37b8]",
    items: [
      [Money03Icon, "Payments"],
      [Agreement01Icon, "Settlements"],
      [Key01Icon, "Sign-ins"],
      [UserAdd01Icon, "New people"],
    ],
  },
  {
    title: "Never does it",
    sub: "Even if you ask",
    icon: UnavailableIcon,
    tile: "bg-[#fbeceb] text-bad",
    chip: "bg-[#fdf3f2] text-[#a8392a]",
    items: [
      [Mail01Icon, "Phishing"],
      [UserBlock01Icon, "Impersonation"],
      [AlertDiamondIcon, "Threats"],
      [StarOffIcon, "Fake reviews"],
    ],
  },
];

/** One status cell: every state is stacked in place and crossfades, so the
 *  row never changes width as the mode changes. */
function Status({ value, className = "" }: { value: "wait" | "sent" | "posted"; className?: string }) {
  const states = [
    { id: "wait", label: "Waits for you", icon: Clock01Icon, cls: "bg-[#fbf1df] text-[#8a5a12]" },
    { id: "sent", label: "Sent", icon: Tick02Icon, cls: "bg-ok text-white" },
    { id: "posted", label: "Posted", icon: Tick02Icon, cls: "bg-ok text-white" },
  ];
  return (
    <span className={`grid flex-none ${className}`}>
      {states.map((st) => (
        <span
          key={st.id}
          aria-hidden={value !== st.id}
          className={`[grid-area:1/1] inline-flex h-7 items-center gap-1.5 rounded-full pr-3 pl-2 text-[13px] font-medium whitespace-nowrap transition-all ease-[cubic-bezier(.22,1,.36,1)] ${st.cls} ${
            value === st.id ? "scale-100 opacity-100 delay-150 duration-500" : "scale-95 opacity-0 duration-150"
          }`}
        >
          <Icon icon={st.icon} className="size-3.5" strokeWidth={st.id === "wait" ? 2 : 2.6} />
          {st.label}
        </span>
      ))}
    </span>
  );
}

export function ControlSection() {
  const [mode, setMode] = useState(0);
  const [touched, setTouched] = useState(false);
  const [ref, seen] = useInView<HTMLDivElement>(0.4);
  const track = useRef<HTMLDivElement>(null);
  const [thumb, setThumb] = useState<{ left: number; top: number; width: number; height: number } | null>(null);

  // Walk through the modes on its own until someone picks one
  useEffect(() => {
    if (!seen || touched) return;
    const t = setInterval(() => setMode((m) => (m + 1) % MODES.length), 3200);
    return () => clearInterval(t);
  }, [seen, touched]);

  useLayoutEffect(() => {
    const measure = () => {
      const el = track.current?.querySelectorAll<HTMLButtonElement>("[role=tab]")[mode];
      if (el) setThumb({ left: el.offsetLeft, top: el.offsetTop, width: el.offsetWidth, height: el.offsetHeight });
    };
    measure();
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, [mode]);

  const m = MODES[mode]!;
  return (
    <section className="mx-auto max-w-6xl px-5 pt-28 sm:px-8">
      <SectionHead center icon={SlidersHorizontalIcon} eyebrow="You stay in control" title="You set the limits" />

      <div ref={ref} className="mt-12 grid grid-cols-[minmax(0,1fr)] justify-items-center">
        <div ref={track} role="tablist" aria-label="Modes" className="relative flex max-w-full flex-wrap justify-center gap-1 rounded-[26px] bg-white/70 p-1.5 shadow-[0_0_0_1px_rgb(31_29_26/0.05)] backdrop-blur sm:rounded-full">
          {thumb && (
            <span
              aria-hidden
              className="absolute rounded-full bg-ink shadow-[0_1px_2px_rgb(0_0_0/0.2)] transition-all duration-500 ease-[cubic-bezier(.22,1,.36,1)]"
              style={{ left: thumb.left, top: thumb.top, width: thumb.width, height: thumb.height }}
            />
          )}
          {MODES.map((x, i) => (
            <button
              key={x.name}
              role="tab"
              aria-selected={mode === i}
              onClick={() => {
                setTouched(true);
                setMode(i);
              }}
              className={`relative z-10 h-10 rounded-full px-3.5 text-[14px] font-medium whitespace-nowrap transition-colors duration-300 sm:px-5 sm:text-[14.5px] ${
                mode === i ? "text-white" : "text-ink-soft hover:text-ink"
              } ${!thumb && mode === i ? "bg-ink" : ""}`}
            >
              {x.name}
            </button>
          ))}
        </div>

        <div className="mt-5 grid text-center">
          {MODES.map((x, i) => (
            <p
              key={x.name}
              aria-hidden={mode !== i}
              className={`[grid-area:1/1] text-[16px] text-muted transition-all ${mode === i ? "translate-y-0 opacity-100 delay-150 duration-500" : "translate-y-1 opacity-0 duration-150"}`}
            >
              {x.line}
            </p>
          ))}
        </div>

        <div className="relative mt-8 w-full max-w-3xl overflow-hidden rounded-[34px] p-2 sm:p-3">
          <div aria-hidden className="law-sky" />
          <div className="relative overflow-hidden rounded-[28px] bg-white shadow-[0_0_0_1px_rgb(31_29_26/0.06),0_30px_60px_-36px_rgb(60_50_120/0.45)]">
            <div className="flex items-center justify-between gap-3 px-5 pt-5 pb-2 sm:px-6">
              <span className="flex min-w-0 items-center gap-2.5">
                <img src="/logos/flipkart.png" alt="" width={22} height={22} className="size-[22px] flex-none rounded-md" />
                <span className="truncate text-[15px] font-semibold">Samsung TV replacement</span>
              </span>
              <span className="hidden flex-none sm:grid">
                {MODES.map((x, i) => (
                  <span
                    key={x.name}
                    aria-hidden={mode !== i}
                    className={`[grid-area:1/1] justify-self-end rounded-full bg-sand px-2.5 py-1 text-[12px] font-medium whitespace-nowrap text-ink-soft transition-opacity ${mode === i ? "opacity-100 delay-150 duration-400" : "opacity-0 duration-150"}`}
                  >
                    {x.name}
                  </span>
                ))}
              </span>
            </div>
            <ul className="grid grid-cols-[minmax(0,1fr)] gap-1 px-2 pb-2 sm:px-3">
              {OUTBOX.map((o, i) => (
                <li key={o.title} className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-x-3.5 gap-y-2 rounded-[18px] px-3 py-3 sm:grid-cols-[auto_minmax(0,1fr)_auto] sm:px-3.5">
                  <MarkTile mark={o.mark} />
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-1.5 text-[14.5px] font-semibold">
                      <span className="truncate">{o.title}</span>
                      {o.locked && <Icon icon={SquareLock02Icon} className="size-3.5 flex-none text-muted" />}
                    </span>
                    <span className="block truncate text-[13px] text-muted">{o.to}</span>
                  </span>
                  <Status value={m.status[i]!} className="col-start-2 justify-items-start sm:col-start-3 sm:justify-items-end" />
                </li>
              ))}
            </ul>
            <div className="grid gap-2 bg-paper p-2 sm:grid-cols-2 sm:p-3">
              {GUARDS.map((g) => (
                <div key={g.title} className="rounded-[20px] bg-white p-4 shadow-[0_0_0_1px_rgb(31_29_26/0.05)] sm:p-5">
                  <div className="flex items-center gap-3">
                    <span className={`inline-flex size-9 flex-none items-center justify-center rounded-[11px] ${g.tile}`}>
                      <Icon icon={g.icon} className="size-[18px]" strokeWidth={1.9} />
                    </span>
                    <span>
                      <span className="block text-[14.5px] font-semibold">{g.title}</span>
                      <span className="block text-[12.5px] text-muted">{g.sub}</span>
                    </span>
                  </div>
                  <ul className="mt-4 grid grid-cols-2 gap-1.5">
                    {g.items.map(([icon, label]) => (
                      <li key={label} className={`flex items-center gap-2 rounded-[12px] px-2.5 py-2 text-[13px] font-medium ${g.chip}`}>
                        <Icon icon={icon} className="size-[15px] flex-none" strokeWidth={1.9} />
                        <span className="truncate">{label}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
