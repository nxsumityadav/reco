import { Cta, Sky } from "@/components/ui";
import { UseCaseCard } from "@/components/use-case-card";
import { CATEGORIES, USE_CASES, useCasesIn } from "@/data/use-cases";

export function UseCasesIndex() {
  return (
    <>
      <section className="relative overflow-hidden pt-[76px]">
        <Sky />
        <div className="relative mx-auto grid max-w-3xl justify-items-center px-5 pt-16 pb-6 text-center sm:px-8 sm:pt-24">
          <p className="pill pl-3.5">{USE_CASES.length} ways Reco helps</p>
          <h1 className="display mt-8 text-[44px] sm:text-[76px]">What can Reco do for you?</h1>
          <p className="mt-6 max-w-lg text-[17px] leading-relaxed text-ink-soft sm:text-[19px]">
            Anything that ends with a brand owing you money, a fix or an answer.
          </p>
          <nav aria-label="Categories" className="mt-10 flex flex-wrap justify-center gap-2">
            {CATEGORIES.map((c) => (
              <a key={c.id} href={`#${c.id}`} className="btn btn-light btn-sm">
                {c.name}
              </a>
            ))}
          </nav>
        </div>
      </section>

      <div className="mx-auto grid max-w-6xl gap-28 px-5 pt-20 sm:px-8">
        {CATEGORIES.map((c) => (
          <section key={c.id} id={c.id} aria-labelledby={`${c.id}-h`} className="scroll-mt-28">
            <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-end">
              <h2 id={`${c.id}-h`} className="heading text-[32px] sm:text-[44px]">
                {c.name}
              </h2>
              <p className="text-[16px] text-muted">{c.line}</p>
            </div>
            <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {useCasesIn(c.id).map((u) => (
                <UseCaseCard key={u.slug} u={u} />
              ))}
            </div>
          </section>
        ))}
      </div>

      <Cta />
    </>
  );
}
