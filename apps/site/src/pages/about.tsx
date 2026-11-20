import { Cta, IndiaFlag, Sky } from "@/components/ui";
import { SUPPORT_EMAIL } from "@/seo";

export function AboutPage() {
  return (
    <>
      <section className="relative overflow-hidden pt-[76px]">
        <Sky />
        <div className="relative mx-auto grid max-w-3xl justify-items-center px-5 pt-16 pb-6 text-center sm:px-8 sm:pt-24">
          <p className="pill pl-3.5">
            <IndiaFlag /> Made in India
          </p>
          <h1 className="display mt-8 text-[44px] sm:text-[68px]">Brands should keep their word</h1>
        </div>
      </section>
      <article className="mx-auto grid max-w-2xl gap-6 px-5 pt-12 text-[18px] leading-relaxed text-ink-soft sm:px-8">
        <p>
          Getting a refund or a warranty repair in India often means weeks of chatbots, ticket numbers and emails nobody
          answers. Most people give up and absorb the loss.
        </p>
        <p>
          Reco is a personal AI agent that doesn't give up. It writes to brands, fills their forms, follows up and escalates,
          and you approve every word.
        </p>
        <p>
          It's built for consumers, not companies. It runs on your Mac, keeps your personal details away from the AI, and is
          open source so anyone can check how it works.
        </p>
        <p>
          Questions or a case you'd like help with?{" "}
          <a href={`mailto:${SUPPORT_EMAIL}`} className="text-accent underline-offset-4 hover:underline">
            {SUPPORT_EMAIL}
          </a>
        </p>
      </article>
      <section id="credits" aria-labelledby="credits-title" className="mx-auto max-w-2xl px-5 pt-14 sm:px-8">
        <h2 id="credits-title" className="text-[15px] font-semibold text-ink">
          Film credits
        </h2>
        <p className="mt-2 text-[15px] leading-relaxed text-muted">
          Footage: Refrigerator opening & closing – Cinesim Media; Office employee work and stress – Copyright Free Stock
          Footage; stressed people compilation – All Video Free (all{" "}
          <a href="https://creativecommons.org/licenses/by/3.0/" className="text-ink-soft underline decoration-sand-2 underline-offset-4 hover:decoration-ink" rel="license noopener" target="_blank">
            CC BY
          </a>
          , via YouTube).
        </p>
      </section>
      <Cta />
    </>
  );
}
