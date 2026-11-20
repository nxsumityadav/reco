import { Apple01Icon } from "@hugeicons/core-free-icons";
import { DownloadForm } from "@/components/forms";
import { Icon } from "@/components/icon";
import { Cta, Sky } from "@/components/ui";

const STEPS = [
  { title: "Install", body: "Open the downloaded file and drag Reco into Applications." },
  {
    title: "Open it once",
    body: "Test builds aren't notarized yet, so macOS stops the first launch. Go to System Settings, Privacy & Security, and click Open Anyway. On macOS 14 or earlier, right-click Reco and choose Open.",
  },
  { title: "Connect your AI", body: "Add a free Gemini key, any other AI key, or pick OpenCode to start without one." },
];

export function DownloadPage() {
  return (
    <>
      <section className="relative overflow-hidden pt-[76px]">
        <Sky />
        <div className="relative mx-auto grid max-w-2xl justify-items-center px-5 pt-16 pb-10 text-center sm:px-8 sm:pt-24">
          <span className="inline-flex size-16 items-center justify-center rounded-[20px] bg-white/70 shadow-[0_0_0_1px_rgb(31_29_26/0.06)]">
            <img src="/logo.svg" alt="" width={40} height={40} />
          </span>
          <h1 className="display mt-8 text-[44px] sm:text-[68px]">Download Reco</h1>
          <p className="mt-5 max-w-md text-[17px] leading-relaxed text-ink-soft sm:text-[19px]">
            Early access is invite only. Enter your code to get the Mac app.
          </p>
          <div className="mt-10 grid w-full justify-items-center">
            <DownloadForm />
          </div>
          <p className="mt-2 inline-flex items-center gap-1.5 text-[13px] text-muted">
            <Icon icon={Apple01Icon} className="size-4" />
            For Mac. No code yet? <a href="#waitlist" className="text-ink underline-offset-4 hover:underline">Join the waitlist</a>
          </p>
        </div>
      </section>

      <section aria-labelledby="setup" className="mx-auto max-w-5xl px-5 pt-20 sm:px-8">
        <h2 id="setup" className="heading text-center text-[30px] sm:text-[40px]">
          Set up in two minutes
        </h2>
        <ol className="mt-12 grid gap-4 sm:grid-cols-3">
          {STEPS.map((s, i) => (
            <li key={s.title} className="rounded-[24px] bg-white/70 p-7 shadow-[0_0_0_1px_rgb(31_29_26/0.05)]">
              <span className="font-serif text-[40px] leading-none font-semibold text-accent/25">{i + 1}</span>
              <h3 className="mt-4 text-[17px] font-semibold">{s.title}</h3>
              <p className="mt-2 text-[14px] leading-relaxed text-ink-soft">{s.body}</p>
            </li>
          ))}
        </ol>
      </section>

      <Cta title="No invite yet? Get on the list" />
    </>
  );
}
