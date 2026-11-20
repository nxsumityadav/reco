import { lazy, Suspense } from "react";
import {
  ArrowRight01Icon,
} from "@hugeicons/core-free-icons";
import { Icon } from "@/components/icon";
import { Bento } from "@/components/bento";
import { PrivacySection } from "@/components/privacy";
import { Announce, BrandMarquee, ClientOnly, Cta, Faqs, IndiaFlag, SectionHead, Sky } from "@/components/ui";
import { UseCaseTabs } from "@/components/use-case-card";
import "@/demo/demo.css";

const RecoDemo = lazy(() => import("@/demo/reco-demo"));

export const HOME_STEPS = [
  { title: "Tell Reco what went wrong", body: "A sentence is enough. Add the invoice or forward the order email." },
  { title: "Approve what it sends", body: "Reco drafts the email, form or post. Nothing goes out until you say yes." },
  { title: "It follows up until it's fixed", body: "It watches for replies, nudges, and escalates when brands go quiet." },
];

export const HOME_FAQS = [
  {
    q: "What is Reco?",
    a: "Reco is a personal AI agent for consumers in India. It gets brands to honour refunds, warranties, cancellations and compensation by writing emails, filling forms and following up for you, with your approval on every message.",
  },
  {
    q: "How does Reco get my money back?",
    a: "It writes to the brand from your own email with the facts and rules that apply, follows up when they go quiet, escalates to the company's grievance officer, and prepares a National Consumer Helpline complaint if needed.",
  },
  {
    q: "Is Reco free?",
    a: "Yes, during early access. Reco uses your own AI key (a free Gemini key works), or OpenCode with no key at all.",
  },
  {
    q: "Is my data safe with Reco?",
    a: "Your files are never stored on Reco's servers. Personal details like your phone and address are encrypted and hidden from the AI. With your own keys everything runs on your Mac, keys encrypted. The code is open source.",
  },
  {
    q: "Will Reco send anything without asking me?",
    a: "No. By default every email, post and form waits for your approval. You can give it more freedom later if you want.",
  },
  {
    q: "Does Reco work 24/7?",
    a: "Reco checks for replies and sends follow-ups on schedule whenever your Mac is awake. Reco Cloud, coming later, keeps it working with the lid closed.",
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
      <div className="relative mx-auto grid max-w-5xl justify-items-center px-5 pt-12 text-center sm:px-8 sm:pt-16">
        <Announce href="/use-cases" tag={<><IndiaFlag /> Made for India</>}>
          Early access is open
        </Announce>
        <h1 className="display mt-7 max-w-4xl text-[42px] sm:text-[72px]">
          <span className="block">Meet Reco,</span>
          <span className="block text-balance">the agent that gets your money back</span>
        </h1>
        <p className="mt-5 max-w-lg text-[17px] leading-relaxed text-balance text-ink-soft sm:text-[19px]">
          Refunds, warranties and cancellations, chased for you 24/7.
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
      <SectionHead center eyebrow="What Reco does" title="Everything you'd do, done for you" />
      <Bento />
    </section>
  );
}

function HowItWorks() {
  return (
    <section id="how" className="mx-auto max-w-6xl px-5 pt-28 sm:px-8">
      <SectionHead center eyebrow="How it works" title="Three steps. One of them is yours" />
      <ol className="mt-16 grid gap-12 sm:grid-cols-3 sm:gap-8">
        {HOME_STEPS.map((s, i) => (
          <li key={s.title} className="grid content-start justify-items-center gap-4 text-center">
            <span className="font-serif text-[56px] leading-none font-semibold text-accent/25">{i + 1}</span>
            <h3 className="text-[19px] font-semibold tracking-[-0.01em]">{s.title}</h3>
            <p className="max-w-xs text-[15px] leading-relaxed text-ink-soft">{s.body}</p>
          </li>
        ))}
      </ol>
    </section>
  );
}

function UseCases() {
  return (
    <section className="mx-auto max-w-6xl px-5 pt-28 sm:px-8">
      <SectionHead center eyebrow="Use cases" title="One agent for every “please refund me”" />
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
      <Features />
      <HowItWorks />
      <UseCases />
      <PrivacySection />
      <Faqs items={HOME_FAQS} />
      <Cta />
    </>
  );
}
