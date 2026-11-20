import { Folder01Icon, LaptopIcon, SecurityLockIcon, SourceCodeIcon, UserCheck01Icon } from "@hugeicons/core-free-icons";
import { Icon, type IconData } from "@/components/icon";
import { Play } from "@/components/in-view";
import "./privacy.css";

const POINTS: { icon: IconData; title: string; body: string }[] = [
  { icon: LaptopIcon, title: "Runs on your Mac", body: "Your cases live on your computer." },
  { icon: UserCheck01Icon, title: "Nothing without your OK", body: "Every email, post and form waits for you." },
  { icon: Folder01Icon, title: "Your files stay yours", body: "Never on our servers: your own Drive, or your Mac." },
  { icon: SourceCodeIcon, title: "Open source", body: "Read every line. Build it yourself." },
];

/** A detail: shows the vault placeholder, then the real value the brand receives. */
function Secret({ token, value }: { token: string; value: string }) {
  return (
    <span className="pv-secret">
      <span className="pv-token">{`{{${token}}}`}</span>
      <span className="pv-value">{value}</span>
    </span>
  );
}

function Vault() {
  return (
    <Play className="pv-vault" threshold={0.4}>
      <div className="pv-switch" aria-hidden>
        <span className="pv-thumb" />
        <span className="pv-tab pv-tab--ai">What the AI sees</span>
        <span className="pv-tab pv-tab--brand">What Samsung gets</span>
      </div>
      <p className="mt-7 text-[17px] leading-[1.9] text-white/85 sm:text-[19px]">
        Please send the technician to <Secret token="vault.address" value="14, 3rd Cross, Indiranagar" /> and call me on{" "}
        <Secret token="vault.phone" value="+91 98450 12345" /> before the visit.
      </p>
      <p className="mt-6 text-[14px] text-white/50">
        Your phone, address and PIN live in a local vault. The AI writes with placeholders; the real details are filled in only
        as the message leaves your Mac.
      </p>
    </Play>
  );
}

export function PrivacySection() {
  return (
    <section id="privacy" className="mx-auto mt-28 max-w-[1400px] px-3 sm:px-6">
      <div className="pv-panel relative overflow-hidden rounded-[40px] bg-[#16141c] px-5 py-20 text-white sm:px-12 sm:py-28">
        <div aria-hidden className="pv-glow" />
        <div className="relative mx-auto max-w-6xl">
          <div className="mx-auto grid max-w-2xl justify-items-center gap-4 text-center">
            <p className="inline-flex items-center gap-2 rounded-full bg-white/[0.08] py-1.5 pr-3.5 pl-2 text-[14px] font-medium text-white/80 shadow-[inset_0_0_0_1px_rgb(255_255_255/0.08)]">
              <span className="inline-flex size-6 items-center justify-center rounded-full bg-white/10">
                <Icon icon={SecurityLockIcon} className="size-[15px] text-white" />
              </span>
              Privacy and security
            </p>
            <h2 className="heading text-[36px] sm:text-[56px]">Private by design</h2>
            <p className="max-w-md text-[17px] leading-relaxed text-white/65">Your data, your keys, your call on every word.</p>
          </div>
          <div className="mt-16 grid grid-cols-[minmax(0,1fr)] gap-3 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.5fr)_minmax(0,1fr)]">
            <div className="grid gap-3">
              {POINTS.slice(0, 2).map((p, i) => (
                <Point key={p.title} p={p} i={i} />
              ))}
            </div>
            <Vault />
            <div className="grid gap-3">
              {POINTS.slice(2).map((p, i) => (
                <Point key={p.title} p={p} i={i + 2} />
              ))}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

function Point({ p, i }: { p: (typeof POINTS)[number]; i: number }) {
  return (
    <div className="pv-point rounded-[26px] bg-white/[0.055] p-6 shadow-[inset_0_0_0_1px_rgb(255_255_255/0.06)] sm:p-7" style={{ ["--i" as string]: i }}>
      <span className="inline-flex size-10 items-center justify-center rounded-xl bg-white/[0.08]">
        <Icon icon={p.icon} className="size-5 text-white" />
      </span>
      <h3 className="mt-5 text-[17px] font-semibold">{p.title}</h3>
      <p className="mt-1.5 text-[14.5px] leading-relaxed text-white/60">{p.body}</p>
    </div>
  );
}
