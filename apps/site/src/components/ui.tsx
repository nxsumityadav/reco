import { useEffect, useState, type ReactNode } from "react";
import { Add01Icon, ArrowRight01Icon, HelpCircleIcon } from "@hugeicons/core-free-icons";
import {
  siApple,
  siAirbnb,
  siAirindia,
  siAirtel,
  siBigbasket,
  siBookmyshow,
  siHdfcbank,
  siIcicibank,
  siIndigo,
  siJio,
  siNetflix,
  siOyo,
  siPaytm,
  siPhonepe,
  siSamsung,
  siSpotify,
  siSwiggy,
  siUber,
  siZomato,
  type SimpleIcon,
} from "simple-icons";
import { Icon, type IconData } from "@/components/icon";
import { WaitlistForm } from "@/components/forms";
import { SUPPORT_EMAIL } from "@/seo";

/** The brand sky behind heroes and CTAs. */
export function Sky({ solid, className = "" }: { solid?: boolean; className?: string }) {
  return <div aria-hidden className={`sky ${className}`} data-solid={solid || undefined} />;
}

/**
 * Apple's logo (the bitten-apple silhouette, from Simple Icons), for marking
 * the Mac. Inherits the text colour; nudged up a hair so it sits on the
 * text's cap height the way macOS download buttons draw it.
 */
export function AppleLogo({ className = "size-4" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={`flex-none -translate-y-px ${className}`} fill="currentColor" role="img" aria-label="Mac">
      <path d={siApple.path} />
    </svg>
  );
}

/** India's flag at its true 3:2 proportions, with the 24-spoke chakra. */
export function IndiaFlag({ className = "h-3 w-[18px]" }: { className?: string }) {
  const spokes = Array.from({ length: 24 }, (_, i) => {
    const a = (i * Math.PI) / 12;
    return <line key={i} x1="15" y1="10" x2={15 + 2.6 * Math.cos(a)} y2={10 + 2.6 * Math.sin(a)} />;
  });
  return (
    <svg viewBox="0 0 30 20" className={`flex-none overflow-hidden rounded-[2px] ${className}`} role="img" aria-label="India">
      <rect width="30" height="20" fill="#fff" />
      <rect width="30" height="6.67" fill="#FF9933" />
      <rect y="13.33" width="30" height="6.67" fill="#138808" />
      <g stroke="#000080" strokeWidth="0.35">
        <circle cx="15" cy="10" r="2.9" fill="none" strokeWidth="0.5" />
        {spokes}
      </g>
      <circle cx="15" cy="10" r="0.55" fill="#000080" />
      <rect width="30" height="20" fill="none" stroke="rgb(0 0 0 / .12)" strokeWidth="0.6" />
    </svg>
  );
}

/** A small "New · …" announcement pill above a hero headline. */
export function Announce({ href, tag, children }: { href: string; tag: ReactNode; children: ReactNode }) {
  return (
    <a href={href} className="pill group transition-colors hover:bg-white/80">
      <span className="pill-tag">{tag}</span>
      <span>{children}</span>
      <Icon icon={ArrowRight01Icon} className="size-3.5 text-muted transition-transform group-hover:translate-x-0.5" />
    </a>
  );
}

/** A section label as a chip with its icon, matching the privacy section's. */
export function EyebrowChip({ icon, children }: { icon: IconData; children: ReactNode }) {
  return (
    <p className="inline-flex w-fit items-center gap-2 rounded-full bg-white/75 py-1.5 pr-3.5 pl-1.5 text-[14px] font-medium text-ink-soft shadow-[0_0_0_1px_rgb(31_29_26/0.06)] backdrop-blur">
      <span className="inline-flex size-6 items-center justify-center rounded-full bg-gradient-to-br from-[#fff1e4] via-[#efeaff] to-[#e2f4fa] text-accent shadow-[inset_0_0_0_1px_rgb(80_72_229/0.12)]">
        <Icon icon={icon} className="size-[14px]" strokeWidth={1.9} />
      </span>
      {children}
    </p>
  );
}

export function SectionHead({ eyebrow, icon, title, sub, center }: { eyebrow?: string; icon?: IconData; title: ReactNode; sub?: ReactNode; center?: boolean }) {
  return (
    <div className={`grid gap-4 ${center ? "mx-auto max-w-2xl justify-items-center text-center" : "max-w-2xl"}`}>
      {eyebrow && (icon ? <EyebrowChip icon={icon}>{eyebrow}</EyebrowChip> : <p className="eyebrow">{eyebrow}</p>)}
      <h2 className="heading text-[34px] sm:text-[48px]">{title}</h2>
      {sub && <p className="text-[17px] leading-relaxed text-pretty text-ink-soft sm:text-[18px]">{sub}</p>}
    </div>
  );
}

export function Faqs({ items, title = "Questions, answered" }: { items: { q: string; a: string }[]; title?: string }) {
  return (
    <section aria-labelledby="faq" className="mx-auto max-w-6xl px-5 pt-28 sm:px-8">
      <div className="grid gap-10 lg:grid-cols-[1fr_1.6fr] lg:gap-16">
        <div className="grid content-start gap-4 lg:sticky lg:top-28">
          <EyebrowChip icon={HelpCircleIcon}>FAQ</EyebrowChip>
          <h2 id="faq" className="heading text-[34px] sm:text-[48px]">
            {title}
          </h2>
          <p className="text-[16px] leading-relaxed text-muted">
            Anything else?{" "}
            <a href={`mailto:${SUPPORT_EMAIL}`} className="text-ink underline decoration-sand-2 underline-offset-4 hover:decoration-ink">
              Write to us
            </a>
            .
          </p>
        </div>
        <div className="grid gap-2.5">
          {items.map((f, i) => (
            <details key={f.q} name="faq" className="faq" open={i === 0}>
              <summary>
                <h3 className="text-[16px] font-medium sm:text-[17px]">{f.q}</h3>
                <span className="faq-icon inline-flex size-8 flex-none items-center justify-center rounded-full">
                  <Icon icon={Add01Icon} className="size-4" strokeWidth={2} />
                </span>
              </summary>
              <p className="text-[15px] sm:text-[16px]">{f.a}</p>
            </details>
          ))}
        </div>
      </div>
    </section>
  );
}

/** The closing call to action: the sky, one line, the waitlist. */
export function Cta({ title = "Your own support team, from one message" }: { title?: string }) {
  return (
    <section id="waitlist" className="relative mx-auto mt-32 max-w-[1400px] px-3 sm:px-6">
      <div className="relative overflow-hidden rounded-[36px] px-6 py-24 sm:py-32">
        <Sky solid />
        <div className="relative mx-auto grid max-w-2xl justify-items-center gap-8 text-center">
          <h2 className="display text-[40px] sm:text-[60px]">{title}</h2>
          <p className="max-w-md text-[17px] text-ink-soft">Free to start. Mac app now, 24/7 in the cloud soon.</p>
          <WaitlistForm center />
        </div>
      </div>
    </section>
  );
}

/** Renders children only after hydration: for things that need the browser. */
export function ClientOnly({ children, fallback = null }: { children: ReactNode; fallback?: ReactNode }) {
  const [ready, setReady] = useState(false);
  useEffect(() => setReady(true), []);
  return <>{ready ? children : fallback}</>;
}

type Brand = { name: string; si?: SimpleIcon; png?: string };
const ROW_A: Brand[] = [
  { name: "Flipkart", png: "flipkart" },
  { name: "Amazon", png: "amazon" },
  { name: "Swiggy", si: siSwiggy },
  { name: "Zomato", si: siZomato },
  { name: "Myntra", png: "myntra" },
  { name: "Airtel", si: siAirtel },
  { name: "Jio", si: siJio },
  { name: "Croma", png: "croma" },
  { name: "Nykaa", png: "nykaa" },
  { name: "Samsung", si: siSamsung },
  { name: "Blinkit", png: "blinkit" },
];
const ROW_B: Brand[] = [
  { name: "IndiGo", si: siIndigo },
  { name: "Air India", si: siAirindia },
  { name: "Uber", si: siUber },
  { name: "OYO", si: siOyo },
  { name: "Airbnb", si: siAirbnb },
  { name: "Netflix", si: siNetflix },
  { name: "Spotify", si: siSpotify },
  { name: "BookMyShow", si: siBookmyshow },
  { name: "Paytm", si: siPaytm },
  { name: "PhonePe", si: siPhonepe },
  { name: "HDFC Bank", si: siHdfcbank },
  { name: "ICICI Bank", si: siIcicibank },
  { name: "bigbasket", si: siBigbasket },
  { name: "Tata CLiQ", png: "tatacliq" },
];

function BrandItem({ b }: { b: Brand }) {
  return (
    <li className="flex flex-none items-center gap-2.5 px-7 text-[17px] font-medium tracking-[-0.01em] text-ink-soft/80">
      {b.si ? (
        <svg viewBox="0 0 24 24" className="size-[22px] flex-none" fill="currentColor" aria-hidden>
          <path d={b.si.path} />
        </svg>
      ) : (
        <img src={`/logos/${b.png}.png`} alt="" width={22} height={22} loading="lazy" className="size-[22px] flex-none rounded-[5px] opacity-80 grayscale" />
      )}
      {b.name}
    </li>
  );
}

function Track({ brands, reverse, duration }: { brands: Brand[]; reverse?: boolean; duration: number }) {
  // Two copies side by side; the track slides by exactly one copy and loops.
  return (
    <div className="marquee-mask overflow-hidden">
      <ul
        aria-hidden
        className="flex w-max animate-marquee hover:[animation-play-state:paused]"
        style={{ ["--marquee-duration" as string]: `${duration}s`, animationDirection: reverse ? "reverse" : undefined }}
      >
        {[...brands, ...brands].map((b, i) => (
          <BrandItem key={`${b.name}-${i}`} b={b} />
        ))}
      </ul>
    </div>
  );
}

/** Brands people take Reco to, drifting past in two rows. */
export function BrandMarquee() {
  return (
    <section aria-label="Brands Reco writes to" className="pt-20 sm:pt-24">
      <p className="text-center text-[15px] text-muted">For refunds, claims and cancellations with</p>
      <div className="mt-8 grid gap-5">
        <Track brands={ROW_A} duration={48} />
        <Track brands={ROW_B} duration={56} reverse />
      </div>
      <p className="sr-only">
        Flipkart, Amazon, Swiggy, Zomato, Myntra, Airtel, Jio, Croma, Nykaa, Samsung, Blinkit, IndiGo, Air India, Uber, OYO,
        Airbnb, Netflix, Spotify, BookMyShow, Paytm, PhonePe, HDFC Bank, ICICI Bank, bigbasket, Tata CLiQ and more.
      </p>
    </section>
  );
}
