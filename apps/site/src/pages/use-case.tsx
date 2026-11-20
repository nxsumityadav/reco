import { BrowserIcon, MoneyBag02Icon, Route01Icon, CourtHouseIcon, Mail01Icon, Megaphone01Icon, Tick02Icon } from "@hugeicons/core-free-icons";
import { Icon, type IconData } from "@/components/icon";
import { Play } from "@/components/in-view";
import { UseCaseCard } from "@/components/use-case-card";
import { Cta, Faqs, SectionHead, Sky } from "@/components/ui";
import { CATEGORIES, USE_CASES, type Channel, type UseCase } from "@/data/use-cases";

const CHANNEL: Record<Channel, { icon: IconData; label: string }> = {
  email: { icon: Mail01Icon, label: "Email" },
  form: { icon: BrowserIcon, label: "Web form" },
  post: { icon: Megaphone01Icon, label: "Post" },
  complaint: { icon: CourtHouseIcon, label: "Complaint" },
};

/** A still of the case in the app: what you said, what Reco sent, how it ended. */
export function CaseCard({ u }: { u: UseCase }) {
  const ch = CHANNEL[u.card.channel];
  return (
    <Play className="cc mx-auto w-full max-w-[640px] rounded-[28px] bg-white/80 p-3 shadow-[0_0_0_1px_rgb(31_29_26/0.06),0_40px_80px_-30px_rgb(60_50_120/0.35)] backdrop-blur-sm" threshold={0.01}>
      <div className="flex items-center gap-2 px-3 pt-1.5 pb-3">
        {["#ff5f57", "#febc2e", "#28c840"].map((c) => (
          <span key={c} className="size-[11px] rounded-full" style={{ background: c }} />
        ))}
        <span className="ml-3 text-[13px] font-medium text-ink-soft">{u.name}</span>
      </div>
      <div className="grid gap-4 rounded-[20px] bg-paper p-5 text-left sm:p-6">
        <p className="cc-1 ml-auto max-w-[85%] rounded-[18px] bg-sand px-4 py-2.5 text-[15px] leading-snug">{u.card.you}</p>
        <div className="cc-2 rounded-[18px] border border-black/[0.07] bg-white p-4">
          <div className="flex items-center gap-2.5 text-[13px]">
            <span className="inline-flex size-7 items-center justify-center rounded-lg bg-sand">
              <Icon icon={ch.icon} className="size-4 text-ink-soft" />
            </span>
            <span className="font-semibold text-ink">
              {ch.label} to {u.card.to}
            </span>
            <span className="cc-3 ml-auto inline-flex items-center gap-1 rounded-full bg-sand px-2.5 py-1 text-[12px] text-ink-soft">
              <Icon icon={Tick02Icon} className="size-3.5" strokeWidth={2} />
              Approved
            </span>
          </div>
          <p className="mt-3 text-[14px] leading-relaxed text-ink-soft">{u.card.draft}</p>
        </div>
        <div className="cc-4 flex items-center gap-3 rounded-[18px] border border-ok/15 bg-ok-soft px-4 py-3 text-[15px] font-medium text-ok">
          <span className="inline-flex size-6 items-center justify-center rounded-full bg-ok text-white">
            <Icon icon={Tick02Icon} className="size-3.5" strokeWidth={2.4} />
          </span>
          {u.card.result}
        </div>
      </div>
    </Play>
  );
}

export function UseCasePage({ useCase: u }: { useCase: UseCase }) {
  const category = CATEGORIES.find((c) => c.id === u.category)!;
  const related = [...USE_CASES.filter((x) => x.category === u.category && x.slug !== u.slug), ...USE_CASES.filter((x) => x.category !== u.category)].slice(0, 3);

  return (
    <>
      <section className="relative overflow-hidden pt-[76px]">
        <Sky />
        <div className="relative mx-auto grid max-w-4xl justify-items-center px-5 pt-14 text-center sm:px-8 sm:pt-20">
          <nav aria-label="Breadcrumb" className="pill">
            <a href="/use-cases" className="pill-tag hover:bg-paper">
              Use cases
            </a>
            <span>{category.name}</span>
          </nav>
          <h1 className="display mt-8 text-[42px] sm:text-[68px]">{u.h1}</h1>
          <p className="mt-6 max-w-xl text-[17px] leading-relaxed text-pretty text-ink-soft sm:text-[19px]">{u.sub}</p>
          <div className="mt-10 flex flex-wrap justify-center gap-3">
            <a href="#waitlist" className="btn btn-dark">
              Join the waitlist
            </a>
            <a href="#how" className="btn btn-light">
              How it works
            </a>
          </div>
        </div>
        <div className="relative mt-16 px-4 pb-4 sm:mt-20">
          <CaseCard u={u} />
        </div>
      </section>

      <section aria-labelledby="save" className="mx-auto max-w-6xl px-5 pt-28 sm:px-8">
        <SectionHead center icon={MoneyBag02Icon} eyebrow="What you save" title={<span id="save">Money back, hours back</span>} />
        <dl className="mt-14 grid gap-4 lg:grid-cols-[1.35fr_1fr]">
          <div className="relative flex min-h-[300px] flex-col justify-end overflow-hidden rounded-[32px] p-8 sm:p-10">
            <Sky solid />
            <div className="relative">
              <dt className="text-[15px] font-medium text-ink-soft">Typically at stake</dt>
              <dd className="mt-3 text-[52px] leading-[0.95] font-semibold tracking-[-0.045em] sm:text-[72px]">{u.save[0]!.value}</dd>
              <dd className="mt-4 max-w-sm text-[16px] leading-relaxed text-ink-soft">{u.save[0]!.label}</dd>
            </div>
          </div>
          <div className="grid gap-4">
            {u.save.slice(1).map((s) => (
              <div key={s.label} className="flex flex-col justify-end rounded-[32px] bg-white p-8 shadow-[0_0_0_1px_rgb(31_29_26/0.05)]">
                <dd className="text-[44px] leading-none font-semibold tracking-[-0.04em]">{s.value}</dd>
                <dt className="mt-3 text-[15px] leading-relaxed text-muted">{s.label}</dt>
              </div>
            ))}
          </div>
        </dl>
        <p className="mt-5 text-center text-[13px] text-muted">Typical figures for this kind of case. Every case is different.</p>
      </section>

      <section id="how" className="mx-auto max-w-6xl px-5 pt-32 sm:px-8">
        <SectionHead center icon={Route01Icon} eyebrow="How it works" title="You decide. Reco does the rest" />
        <ol className="mt-14 grid gap-4 sm:grid-cols-3">
          {u.steps.map((s, i) => (
            <li key={s.title} className="rounded-[28px] bg-white p-7 shadow-[0_0_0_1px_rgb(31_29_26/0.05)] sm:p-8">
              <span className="inline-flex size-9 items-center justify-center rounded-full bg-gradient-to-br from-[#fff1e4] via-[#efeaff] to-[#e2f4fa] text-[15px] font-semibold text-accent shadow-[inset_0_0_0_1px_rgb(80_72_229/0.12)]">
                {i + 1}
              </span>
              <h3 className="mt-6 text-[18px] font-semibold tracking-[-0.01em]">{s.title}</h3>
              <p className="mt-2 text-[15px] leading-relaxed text-muted">{s.body}</p>
            </li>
          ))}
        </ol>
      </section>

      <Faqs items={u.faqs} />

      <section aria-labelledby="more" className="mx-auto max-w-6xl px-5 pt-32 sm:px-8">
        <h2 id="more" className="heading text-center text-[28px] sm:text-[36px]">
          More Reco can do
        </h2>
        <div className="mt-10 grid gap-4 sm:grid-cols-3">
          {related.map((r) => (
            <UseCaseCard key={r.slug} u={r} />
          ))}
        </div>
      </section>

      <Cta />
    </>
  );
}
