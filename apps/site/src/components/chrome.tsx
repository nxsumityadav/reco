import type { ReactNode } from "react";
import { SUPPORT_EMAIL } from "@/lib";

export function Wordmark({ className = "" }: { className?: string }) {
  return (
    <a href="/" className={`inline-flex items-center gap-2.5 ${className}`} aria-label="Reco home">
      <img src="/logo.svg" alt="" width={28} height={28} className="size-7" draggable={false} />
      <span className="font-serif text-[19px] font-semibold tracking-tight">Reco</span>
    </a>
  );
}

const NAV = [
  ["How it works", "/#how"],
  ["Download", "/#download"],
  ["About", "/#about"],
] as const;

export function Header() {
  return (
    <header className="sticky top-0 z-30 bg-paper/85 backdrop-blur-md">
      <div className="mx-auto flex h-16 max-w-6xl items-center gap-6 px-5 sm:px-8">
        <Wordmark />
        <nav className="ml-auto hidden items-center gap-1 sm:flex">
          {NAV.map(([label, href]) => (
            <a key={href} href={href} className="rounded-lg px-3 py-2 text-[14px] text-ink-soft transition-colors hover:bg-sand hover:text-ink">
              {label}
            </a>
          ))}
        </nav>
        <a
          href="/#waitlist"
          className="ml-auto inline-flex h-9 items-center rounded-xl bg-ink px-4 text-[14px] font-medium text-paper transition-colors hover:bg-ink-soft sm:ml-2"
        >
          Get early access
        </a>
      </div>
    </header>
  );
}

export function Footer() {
  return (
    <footer className="mt-24 bg-sand">
      <div className="mx-auto grid max-w-6xl gap-10 px-5 py-14 sm:grid-cols-[1fr_auto] sm:px-8">
        <div className="grid content-start gap-3">
          <Wordmark />
          <p className="max-w-sm text-[14px] leading-relaxed text-muted">
            A Mac app that gets brands to honour warranties, refunds and cancellations. Made in India.
          </p>
        </div>
        <div className="grid grid-cols-2 gap-x-12 gap-y-3 text-[14px]">
          <a href="/#how" className="text-ink-soft hover:text-ink">How it works</a>
          <a href="/privacy" className="text-ink-soft hover:text-ink">Privacy</a>
          <a href="/#download" className="text-ink-soft hover:text-ink">Download</a>
          <a href="/terms" className="text-ink-soft hover:text-ink">Terms</a>
          <a href="/#about" className="text-ink-soft hover:text-ink">About</a>
          <a href={`mailto:${SUPPORT_EMAIL}`} className="text-ink-soft hover:text-ink">Contact</a>
        </div>
        <p className="text-[13px] text-muted sm:col-span-2">
          © {new Date().getFullYear()} Reco. Brand names and logos belong to their owners; Reco isn't affiliated with them.
        </p>
      </div>
    </footer>
  );
}

export function Shell({ children }: { children: ReactNode }) {
  return (
    <>
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:rounded-lg focus:bg-ink focus:px-3 focus:py-2 focus:text-paper">
        Skip to content
      </a>
      <Header />
      <main id="main">{children}</main>
      <Footer />
    </>
  );
}
