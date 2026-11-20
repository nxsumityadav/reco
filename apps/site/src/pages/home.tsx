import { lazy, Suspense } from "react";
import { ArrowRight01Icon, GridViewIcon, Task01Icon } from "@hugeicons/core-free-icons";
import { Icon } from "@/components/icon";
import { Bento } from "@/components/bento";
import { PrivacySection } from "@/components/privacy";
import { ControlSection, HowItWorks, LawSection } from "@/components/sections";
import { Announce, BrandMarquee, ClientOnly, Cta, Faqs, IndiaFlag, SectionHead, Sky } from "@/components/ui";
import { UseCaseTabs } from "@/components/use-case-card";
import "@/demo/demo.css";

const RecoDemo = lazy(() => import("@/demo/reco-demo"));

export { HOME_STEPS } from "@/components/sections";

export const HOME_FAQS = [
  {
    q: "What is Reco?",
    a: "Reco is a personal agent for consumers in India. It gets brands to honour warranty, refund, return, replacement and cancellation claims. You describe the problem once, and it keeps at it until it's sorted.",
  },
  {
    q: "How does Reco get my money back?",
    a: "It gathers the facts from your email and invoices, writes a short plan you approve, then works it step by step: brand support, the grievance officer, a public post, the National Consumer Helpline, and a consumer commission complaint if it comes to that.",
  },
  {
    q: "Does Reco know consumer law?",
    a: "It researches it for each case. It finds relevant judgments from the Supreme Court, High Courts and consumer commissions, checks each against the court's own copy, and cites only the ones it has verified. It isn't a lawyer, so check anything important.",
  },
  {
    q: "Will Reco send anything without asking me?",
    a: "Not unless you let it. There are three modes: ask first (the default), auto for private emails, and full auto. Payments, settlements, sign-ins and writing to someone new always wait for you.",
  },
  {
    q: "Is my data safe with Reco?",
    a: "Reco runs on your Mac. Your phone, address and PIN are encrypted and filled into forms without the AI ever seeing them, and your files never go to Reco's servers. The code is open source.",
  },
  { q: "How much does Reco cost?", a: "It's free to start, with a daily allowance. If you use it a lot, you can bring your own AI key." },
  {
    q: "Does Reco work 24/7?",
    a: "Today it follows up whenever your Mac is awake. Running 24/7 in the cloud, with your laptop closed, is coming soon.",
  },
  {
    q: "Which brands does Reco work with?",
    a: "Any brand you can email or reach through a web form, including Flipkart, Amazon, Myntra, Swiggy, Zomato, IndiGo, Air India, Airtel, Jio and banks.",
  },
  { q: "Is Reco available on Windows or iPhone?", a: "Not yet. Reco is a Mac app for now." },
];

function Hero() {
  return (
    <section className="relative overflow-hidden pt-[76px]">
      <Sky />
      <div className="relative mx-auto grid max-w-6xl justify-items-center px-5 pt-12 text-center sm:px-8 sm:pt-16">
        <Announce href="/download" tag={<><IndiaFlag /> Made for India</>}>
          Early access for Mac
        </Announce>
        <h1 className="display mt-7 text-[clamp(36px,6.2vw,68px)]">
          <span className="block text-balance sm:whitespace-nowrap">The brand has a support team.</span>
          <span className="block">Now you do too.</span>
        </h1>
        <p className="mt-5 max-w-xl text-[17px] leading-relaxed text-balance text-ink-soft sm:text-[19px]">
          Reco chases refunds, warranties, returns and cancellations until they're sorted. Tell it once.
        </p>
        <div className="mt-8 flex flex-wrap justify-center gap-3">
          <a href="#waitlist" className="btn btn-dark">
            Join the waitlist
          </a>
          <a href="/use-cases" className="btn btn-light">
            See use cases
          </a>
        </div>
      </div>

      {/* The app, rising out of the sky and cut by the section's foot */}
      <div className="relative mx-auto mt-12 max-w-[1040px] px-3 sm:mt-14 sm:px-6">
        <div className="demo-slot">
          <div className="demo-slot__box">
          <ClientOnly>
            <Suspense fallback={null}>
              <RecoDemo />
            </Suspense>
          </ClientOnly>
          </div>
        </div>
      </div>
    </section>
  );
}

function Features() {
  return (
    <section id="features" className="mx-auto max-w-6xl px-5 pt-28 sm:px-8">
      <SectionHead center icon={Task01Icon} eyebrow="What Reco does" title="Everything you'd do, without the hours on hold" />
      <Bento />
    </section>
  );
}

function UseCases() {
  return (
    <section className="mx-auto max-w-6xl px-5 pt-28 sm:px-8">
      <SectionHead center icon={GridViewIcon} eyebrow="Use cases" title="One agent for every “please refund me”" />
      <div className="mt-12">
        <UseCaseTabs />
      </div>
      <div className="mt-10 flex justify-center">
        <a href="/use-cases" className="btn btn-light btn-sm">
          All use cases
          <Icon icon={ArrowRight01Icon} className="size-4" />
        </a>
      </div>
    </section>
  );
}

export function Home() {
  return (
    <>
      <Hero />
      <BrandMarquee />
      <HowItWorks />
      <Features />
      <LawSection />
      <ControlSection />
      <UseCases />
      <PrivacySection />
      <Faqs items={HOME_FAQS} />
      <Cta />
    </>
  );
}
