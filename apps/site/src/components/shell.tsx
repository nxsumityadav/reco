import type { ReactNode } from "react";
import { IndiaFlag } from "@/components/ui";
import { SUPPORT_EMAIL } from "@/seo";

export function Wordmark() {
  return (
    <a href="/" className="inline-flex items-center gap-2.5" aria-label="Reco home">
      <img src="/logo.svg" alt="" width={30} height={30} className="size-[30px]" draggable={false} />
      <span className="font-serif text-[21px] font-semibold tracking-[-0.02em]">Reco</span>
    </a>
  );
}

const NAV = [
  ["Use cases", "/use-cases"],
  ["How it works", "/#how"],
  ["Privacy", "/#privacy"],
  ["Download", "/download"],
] as const;

function Header() {
  return (
    <header className="sticky top-0 z-40">
      <div className="absolute inset-0 bg-paper/55 backdrop-blur-xl [mask-image:linear-gradient(#000_70%,transparent)]" />
      <div className="relative mx-auto grid h-[76px] max-w-7xl grid-cols-[1fr_auto] items-center gap-6 px-5 sm:px-8 lg:grid-cols-[1fr_auto_1fr]">
        <Wordmark />
        <nav aria-label="Main" className="hidden items-center gap-1 lg:flex">
          {NAV.map(([label, href]) => (
            <a key={href} href={href} className="rounded-xl px-3.5 py-2 text-[15px] text-ink-soft transition-colors hover:text-ink">
              {label}
            </a>
          ))}
        </nav>
        <div className="flex items-center justify-end gap-2">
          <a href="/use-cases" className="hidden rounded-xl px-3 py-2 text-[15px] text-ink-soft hover:text-ink sm:inline-flex lg:hidden">
            Use cases
          </a>
          <a href="/#waitlist" className="btn btn-dark btn-sm">
            Join the waitlist
          </a>
        </div>
      </div>
    </header>
  );
}

const FOOTER: { title: string; links: [string, string][] }[] = [
  {
    title: "Product",
    links: [
      ["How it works", "/#how"],
      ["Use cases", "/use-cases"],
      ["Privacy and security", "/#privacy"],
      ["Download", "/download"],
    ],
  },
  {
    title: "Use cases",
    links: [
      ["Refunds", "/use-cases/refund-recovery"],
      ["Flight compensation", "/use-cases/flight-compensation"],
      ["E-commerce disputes", "/use-cases/ecommerce-disputes"],
      ["Cancel subscriptions", "/use-cases/subscriptions"],
      ["Consumer complaints", "/use-cases/complaint-filing"],
    ],
  },
  {
    title: "Company",
    links: [
      ["About", "/about"],
      ["Contact", `mailto:${SUPPORT_EMAIL}`],
      ["Join the waitlist", "/#waitlist"],
    ],
  },
  {
    title: "Legal",
    links: [
      ["Privacy", "/privacy"],
      ["Terms", "/terms"],
    ],
  },
];

function Footer() {
  return (
    <footer className="relative mt-32 overflow-hidden">
      <div className="mx-auto max-w-6xl px-5 sm:px-8">
        <div className="grid grid-cols-2 gap-x-8 gap-y-12 sm:grid-cols-4">
          {FOOTER.map((col) => (
            <nav key={col.title} aria-label={col.title} className="grid content-start gap-4">
              <p className="text-[15px] text-muted">{col.title}</p>
              {col.links.map(([label, href]) => (
                <a key={label} href={href} className="w-fit text-[15px] text-ink transition-colors hover:text-accent">
                  {label}
                </a>
              ))}
            </nav>
          ))}
        </div>
        <div className="mt-16 flex flex-col gap-4 text-[15px] text-muted sm:flex-row sm:items-center sm:justify-between">
          <p className="flex items-center gap-3">
            <span>© {__BUILD_YEAR__}</span>
            <span aria-hidden className="h-4 w-px bg-sand-2" />
            <span className="inline-flex items-center gap-2">
              Made in India <IndiaFlag />
            </span>
          </p>
          <p className="inline-flex items-center gap-2 text-ok">
            <span className="relative flex size-2">
              <span className="absolute inset-0 animate-ping rounded-full bg-ok/50" />
              <span className="relative size-2 rounded-full bg-ok" />
            </span>
            Early access open
          </p>
        </div>
      </div>
      {/* The wordmark, pressed into the paper and cut by the page's edge */}
      <div aria-hidden className="mx-auto mt-14 max-w-6xl select-none px-5 sm:px-8">
        <p className="translate-y-[18%] bg-gradient-to-b from-[#bcb7af] via-[#d6d2cb] to-paper bg-clip-text text-center font-serif text-[38vw] leading-[0.78] font-semibold tracking-[-0.05em] text-transparent [filter:drop-shadow(0_1px_0_rgb(255_255_255/0.9))] lg:text-[460px]">
          Reco
        </p>
      </div>
    </footer>
  );
}

export function Shell({ children }: { children: ReactNode }) {
  return (
    <>
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:rounded-lg focus:bg-ink focus:px-3 focus:py-2 focus:text-paper"
      >
        Skip to content
      </a>
      <Header />
      <main id="main" className="-mt-[76px]">
        {children}
      </main>
      <Footer />
    </>
  );
}
