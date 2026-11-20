import { useState } from "react";
import {
  Invoice01Icon,
  Key01Icon,
  LaptopIcon,
  Refresh01Icon,
  RotateLeft01Icon,
  Shield01Icon,
  UserCheck01Icon,
} from "@hugeicons/core-free-icons";
import RecoDemo from "@/demo/reco-demo";
import { DownloadForm, WaitlistForm } from "@/components/forms";
import { Icon, type IconData } from "@/components/icon";
import { SUPPORT_EMAIL } from "@/lib";

const STEPS: { icon: IconData; title: string; body: string }[] = [
  {
    icon: Invoice01Icon,
    title: "Tell it what went wrong",
    body: "Type it out, or drop in the invoice and a few photos. Reco works out the order, the warranty and what the brand owes you.",
  },
  {
    icon: UserCheck01Icon,
    title: "Approve what it sends",
    body: "It drafts emails, posts on X and LinkedIn, and fills complaint forms. Nothing goes out until you say yes.",
  },
  {
    icon: Refresh01Icon,
    title: "It keeps at it",
    body: "Reco watches for replies, follows up when a brand goes quiet, and prepares a National Consumer Helpline complaint if it comes to that.",
  },
];

const BRANDS: [string, string][] = [
  ["flipkart", "Flipkart"],
  ["amazon", "Amazon"],
  ["myntra", "Myntra"],
  ["croma", "Croma"],
  ["swiggy", "Swiggy"],
  ["zomato", "Zomato"],
  ["jio", "Jio"],
  ["nykaa", "Nykaa"],
  ["tatacliq", "Tata CLiQ"],
  ["blinkit", "Blinkit"],
];

const TRUST: { icon: IconData; title: string; body: string }[] = [
  { icon: LaptopIcon, title: "Runs on your Mac", body: "Your cases, documents and history stay on your computer." },
  {
    icon: Key01Icon,
    title: "Your own AI",
    body: "Use a Gemini, OpenAI, Anthropic or OpenRouter key, or start free with OpenCode. Keys are stored encrypted on your Mac.",
  },
  { icon: Shield01Icon, title: "You stay in charge", body: "Choose how much it does alone. Out of the box, it asks before every message." },
];

function Demo() {
  const [run, setRun] = useState(0);
  return (
    <div className="mx-auto max-w-[1040px]">
      <RecoDemo key={run} />
      <div className="mt-3 flex justify-end">
        <button
          type="button"
          onClick={() => setRun((n) => n + 1)}
          className="inline-flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-[13px] text-muted transition-colors hover:bg-sand hover:text-ink"
        >
          <Icon icon={RotateLeft01Icon} className="size-3.5" />
          Replay
        </button>
      </div>
    </div>
  );
}

export function Home() {
  return (
    <>
      {/* Hero */}
      <section className="mx-auto max-w-6xl px-5 pt-14 pb-12 sm:px-8 sm:pt-24 sm:pb-16">
        <h1 className="max-w-3xl font-serif text-[42px] leading-[1.06] font-semibold tracking-[-0.02em] text-balance sm:text-[64px]">
          Make brands keep their promises.
        </h1>
        <p className="mt-6 max-w-2xl text-[17px] leading-relaxed text-pretty text-ink-soft sm:text-[19px]">
          Reco is a Mac app that fights your warranty, refund and cancellation cases with Flipkart, Amazon and the rest. It writes
          the emails, follows up and escalates. You approve every word before it goes.
        </p>
        <div className="mt-9">
          <WaitlistForm />
          <p className="mt-3 text-[13px] text-muted">Mac only for now. People on the list get invites first.</p>
        </div>
      </section>

      <section aria-label="Reco in use" className="px-4 sm:px-8">
        <Demo />
      </section>

      {/* How it works */}
      <section id="how" className="mx-auto max-w-6xl px-5 pt-28 sm:px-8">
        <h2 className="font-serif text-[32px] font-semibold tracking-[-0.015em] sm:text-[40px]">How it works</h2>
        <ol className="mt-12 grid gap-12 sm:grid-cols-3 sm:gap-10">
          {STEPS.map((s, i) => (
            <li key={s.title} className="grid content-start gap-4">
              <span className="inline-flex size-11 items-center justify-center rounded-2xl bg-sand text-ink">
                <Icon icon={s.icon} className="size-[22px]" />
              </span>
              <h3 className="text-[17px] font-semibold">
                <span className="text-muted">{i + 1}.</span> {s.title}
              </h3>
              <p className="text-[15px] leading-relaxed text-ink-soft">{s.body}</p>
            </li>
          ))}
        </ol>

        <div className="mt-24">
          <p className="text-[15px] text-ink-soft">For the brands that keep you waiting</p>
          <ul className="mt-6 grid grid-cols-5 gap-2.5 sm:gap-3 lg:grid-cols-10">
            {BRANDS.map(([id, name]) => (
              <li key={id} className="flex aspect-square items-center justify-center rounded-2xl bg-sand">
                <img
                  src={`/logos/${id}.png`}
                  alt={name}
                  title={name}
                  width={32}
                  height={32}
                  loading="lazy"
                  className="size-7 rounded-lg sm:size-8 opacity-80 grayscale transition hover:opacity-100 hover:grayscale-0"
                />
              </li>
            ))}
          </ul>
        </div>
      </section>

      {/* Trust */}
      <section className="mx-auto max-w-6xl px-5 pt-28 sm:px-8">
        <h2 className="font-serif text-[32px] font-semibold tracking-[-0.015em] sm:text-[40px]">Yours, on your Mac</h2>
        <div className="mt-12 grid gap-10 sm:grid-cols-3">
          {TRUST.map((t) => (
            <div key={t.title} className="grid content-start gap-3">
              <Icon icon={t.icon} className="size-[22px] text-accent" />
              <h3 className="text-[17px] font-semibold">{t.title}</h3>
              <p className="text-[15px] leading-relaxed text-ink-soft">{t.body}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Waitlist and download */}
      <section className="mx-auto grid max-w-6xl gap-4 px-5 pt-28 sm:px-8 lg:grid-cols-2">
        <div id="waitlist" className="grid content-start gap-4 rounded-[28px] bg-sand p-7 sm:p-10">
          <h2 className="font-serif text-[28px] font-semibold tracking-[-0.015em] sm:text-[32px]">Get early access</h2>
          <p className="max-w-md text-[15px] leading-relaxed text-ink-soft">
            We're letting people in a few at a time. Leave your email and we'll send you an invite.
          </p>
          <div className="mt-3">
            <WaitlistForm />
          </div>
        </div>
        <div id="download" className="grid content-start gap-4 rounded-[28px] bg-sand p-7 sm:p-10">
          <h2 className="font-serif text-[28px] font-semibold tracking-[-0.015em] sm:text-[32px]">Have an invite?</h2>
          <p className="max-w-md text-[15px] leading-relaxed text-ink-soft">
            Enter your code to download Reco for Mac. No code yet? Join the waitlist and we'll send one.
          </p>
          <div className="mt-3">
            <DownloadForm />
          </div>
        </div>
      </section>

      {/* About */}
      <section id="about" className="mx-auto max-w-6xl px-5 pt-28 sm:px-8">
        <div className="max-w-2xl">
          <h2 className="font-serif text-[32px] font-semibold tracking-[-0.015em] sm:text-[40px]">About</h2>
          <div className="mt-8 grid gap-5 text-[16px] leading-relaxed text-ink-soft">
            <p>
              Getting a refund or a warranty repair in India often means weeks of chatbots, ticket numbers and emails nobody
              answers. Most people give up and eat the loss. Reco is built so you don't have to.
            </p>
            <p>
              It's an independent project, made in India and built in the open. It knows how the big shopping, food delivery
              and telecom brands handle complaints, and where to escalate when they don't. Reco Cloud, which keeps working when
              your laptop is closed, comes later.
            </p>
            <p>
              Questions, ideas, or a case you'd like help with? Write to{" "}
              <a href={`mailto:${SUPPORT_EMAIL}`} className="text-accent underline-offset-4 hover:underline">
                {SUPPORT_EMAIL}
              </a>
              .
            </p>
          </div>
        </div>
      </section>
    </>
  );
}
