import { Cancel01Icon, CourtHouseIcon, Mail01Icon, Search01Icon, ShieldUserIcon, Tick02Icon } from "@hugeicons/core-free-icons";
import { Icon, type IconData } from "@/components/icon";
import { Play } from "@/components/in-view";
import { SectionHead } from "@/components/ui";
import "./bento.css";
import "./sections.css";

/* ---------------------------------------------------------------------------
   How it works: three steps, then the ladder Reco climbs until it's sorted.
--------------------------------------------------------------------------- */

export const HOME_STEPS = [
  { title: "Tell it once", body: "Describe the problem in a line. Reco pulls the order, invoice and past replies from your email." },
  { title: "Approve the plan", body: "It writes a short plan: who to contact, in what order, what to ask for. You say yes or change it." },
  { title: "It sees it through", body: "It works the plan step by step, follows up, and climbs the ladder until the brand makes it right." },
];

const LADDER = ["Brand support", "Grievance officer", "Public post", "National Consumer Helpline", "Consumer commission"];

const EXAMPLES = [
  { label: "Refund in 12 days", detail: "after the brand said repair only" },
  { label: "Replacement approved", detail: "at the grievance officer, step 2" },
  { label: "₹7,500 compensation", detail: "for a flight cancelled overnight" },
];

export function HowItWorks() {
  return (
    <section id="how" className="mx-auto max-w-6xl px-5 pt-28 sm:px-8">
      <SectionHead center eyebrow="How it works" title="You describe it once. Reco keeps at it" />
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

      <Play className="ladder mt-4 rounded-[32px] bg-white p-6 shadow-[0_0_0_1px_rgb(31_29_26/0.05)] sm:p-10" threshold={0.3}>
        <div className="flex flex-col justify-between gap-2 sm:flex-row sm:items-end">
          <h3 className="heading text-[26px] sm:text-[32px]">The ladder it climbs</h3>
          <p className="text-[15px] text-muted">It stops the moment your problem is sorted.</p>
        </div>
        <ol className="mt-8 grid gap-2 md:grid-cols-5">
          {LADDER.map((rung, i) => (
            <li key={rung} className="ladder-rung" style={{ ["--i" as string]: i }}>
              <span className="text-[12px] font-medium text-muted">Step {i + 1}</span>
              <span className="mt-1 block text-[15px] leading-snug font-semibold">{rung}</span>
            </li>
          ))}
        </ol>
        <ul className="mt-8 flex flex-wrap gap-2">
          {EXAMPLES.map((e) => (
            <li key={e.label} className="inline-flex items-start gap-2 rounded-[18px] bg-ok-soft/80 py-1.5 pr-3.5 pl-1.5 text-[14px] leading-5 text-ok sm:rounded-full">
              <span className="inline-flex size-5 flex-none items-center justify-center rounded-full bg-ok text-white">
                <Icon icon={Tick02Icon} className="size-3" strokeWidth={2.6} />
              </span>
              <span>
                <span className="font-semibold">{e.label}</span> <span className="text-ok/80">{e.detail}</span>
              </span>
            </li>
          ))}
          <li className="self-center text-[13px] text-muted">Example cases, to show how it works.</li>
        </ul>
      </Play>
    </section>
  );
}

/* ---------------------------------------------------------------------------
   Backed by the law: research in parallel, judgments checked at the source.
--------------------------------------------------------------------------- */

const RESEARCH: { icon: IconData; title: string; result: string }[] = [
  { icon: Search01Icon, title: "Brand policy", result: "1 year warranty, repair or replace" },
  { icon: CourtHouseIcon, title: "Case law", result: "3 judgments found, all verified" },
  { icon: Mail01Icon, title: "Your email", result: "Invoice and 2 support replies" },
];

export function LawSection() {
  return (
    <section className="mx-auto max-w-6xl px-5 pt-28 sm:px-8">
      <div className="grid items-center gap-12 lg:grid-cols-[1fr_1.1fr] lg:gap-16">
        <div className="grid content-start gap-5">
          <p className="eyebrow">Backed by the law</p>
          <h2 className="heading text-[34px] sm:text-[48px]">It cites the law. Only what it has checked</h2>
          <p className="text-[17px] leading-relaxed text-ink-soft">
            Before it writes, Reco sends researchers out at once: the brand's own policy, your email, and judgments from the
            Supreme Court, High Courts and consumer commissions. Each judgment is checked against the court's own copy, and
            only verified ones make it into your letter.
          </p>
          <p className="text-[15px] text-muted">You can watch every researcher work.</p>
        </div>

        <Play className="research relative overflow-hidden rounded-[32px] p-2" threshold={0.35}>
          <div aria-hidden className="research-sky" />
          <div className="relative grid gap-2.5 p-4 sm:p-6">
            {RESEARCH.map((r, i) => (
              <div key={r.title} className="research-row bx-card flex items-center gap-3 px-4 py-3.5" style={{ ["--i" as string]: i }}>
                <span className="inline-flex size-9 flex-none items-center justify-center rounded-xl bg-sand">
                  <Icon icon={r.icon} className="size-[18px] text-ink-soft" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-[14px] font-semibold">{r.title}</span>
                  <span className="block text-[13px] text-muted">{r.result}</span>
                </span>
                <span className="research-status relative inline-flex size-6 flex-none items-center justify-center">
                  <span className="research-spin" />
                  <span className="research-done inline-flex size-6 items-center justify-center rounded-full bg-ok text-white">
                    <Icon icon={Tick02Icon} className="size-3.5" strokeWidth={2.6} />
                  </span>
                </span>
              </div>
            ))}
            <figure className="research-cite bx-card mt-2 p-5">
              <figcaption className="flex items-center justify-between gap-3 text-[12px] font-medium text-muted">
                Supreme Court of India, 1993
                <span className="inline-flex items-center gap-1 rounded-full bg-ok-soft px-2 py-0.5 text-ok">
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
  { name: "Ask first", body: "Every message waits for your OK." },
  { name: "Auto for private emails", body: "Emails to support go out on their own; anything public waits." },
  { name: "Full auto", body: "Reco works the plan and keeps you posted." },
];

export function ControlSection() {
  return (
    <section className="mx-auto max-w-6xl px-5 pt-28 sm:px-8">
      <SectionHead center eyebrow="You stay in control" title="As hands-on or hands-off as you like" />
      <div className="mt-14 grid gap-4 lg:grid-cols-3">
        {MODES.map((m, i) => (
          <div
            key={m.name}
            className={`rounded-[28px] p-7 sm:p-8 ${i === 0 ? "bg-ink text-white" : "bg-white shadow-[0_0_0_1px_rgb(31_29_26/0.05)]"}`}
          >
            <span className={`text-[12px] font-medium ${i === 0 ? "text-white/60" : "text-muted"}`}>{i === 0 ? "Default" : `Mode ${i + 1}`}</span>
            <h3 className="mt-2 text-[19px] font-semibold tracking-[-0.01em]">{m.name}</h3>
            <p className={`mt-2 text-[15px] leading-relaxed ${i === 0 ? "text-white/70" : "text-muted"}`}>{m.body}</p>
          </div>
        ))}
      </div>
      <div className="mt-4 grid gap-4 md:grid-cols-2">
        <div className="rounded-[28px] bg-white p-7 shadow-[0_0_0_1px_rgb(31_29_26/0.05)] sm:p-8">
          <div className="flex items-center gap-2.5">
            <Icon icon={ShieldUserIcon} className="size-5 text-accent" />
            <h3 className="text-[17px] font-semibold">Always waits for you, in every mode</h3>
          </div>
          <ul className="mt-5 flex flex-wrap gap-2">
            {["Money and payments", "Accepting a settlement", "Signing in anywhere", "Writing to someone new"].map((t) => (
              <li key={t} className="rounded-full bg-sand px-3.5 py-1.5 text-[14px] text-ink-soft">
                {t}
              </li>
            ))}
          </ul>
        </div>
        <div className="rounded-[28px] bg-white p-7 shadow-[0_0_0_1px_rgb(31_29_26/0.05)] sm:p-8">
          <div className="flex items-center gap-2.5">
            <Icon icon={Cancel01Icon} className="size-5 text-bad" />
            <h3 className="text-[17px] font-semibold">Won't do it, even if asked</h3>
          </div>
          <ul className="mt-5 flex flex-wrap gap-2">
            {["Phishing", "Pretending to be someone", "Threats", "Fake reviews"].map((t) => (
              <li key={t} className="rounded-full bg-[#fbeceb] px-3.5 py-1.5 text-[14px] text-bad">
                {t}
              </li>
            ))}
          </ul>
        </div>
      </div>
    </section>
  );
}
