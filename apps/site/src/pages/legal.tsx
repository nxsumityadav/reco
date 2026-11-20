import type { ReactNode } from "react";
import { Tick02Icon } from "@hugeicons/core-free-icons";
import { Icon } from "@/components/icon";
import { Sky } from "@/components/ui";
import { SUPPORT_EMAIL } from "@/lib";

const UPDATED = "20 November 2026";
const Mail = () => <a href={`mailto:${SUPPORT_EMAIL}`}>{SUPPORT_EMAIL}</a>;

function Legal({ title, intro, summary, children }: { title: string; intro: string; summary: string[]; children: ReactNode }) {
  return (
    <>
      <section className="relative overflow-hidden pt-[76px]">
        <Sky />
        <div className="relative mx-auto grid max-w-3xl justify-items-center px-5 pt-14 pb-4 text-center sm:px-8 sm:pt-20">
          <p className="pill pl-3.5">Last updated {UPDATED}</p>
          <h1 className="display mt-7 text-[40px] sm:text-[56px]">{title}</h1>
          <p className="mt-5 max-w-xl text-[17px] leading-relaxed text-ink-soft">{intro}</p>
        </div>
      </section>

      <div className="mx-auto max-w-2xl px-5 pt-10 sm:px-8">
        <div className="rounded-[28px] bg-white p-6 shadow-[0_0_0_1px_rgb(31_29_26/0.05)] sm:p-8">
          <p className="text-[13px] font-semibold tracking-wide text-muted uppercase">The short version</p>
          <ul className="mt-5 grid gap-3.5">
            {summary.map((t) => (
              <li key={t} className="flex items-start gap-3 text-[15.5px] leading-snug text-ink">
                <span className="mt-px inline-flex size-[22px] flex-none items-center justify-center rounded-full bg-ok-soft text-ok">
                  <Icon icon={Tick02Icon} className="size-3.5" strokeWidth={2.6} />
                </span>
                {t}
              </li>
            ))}
          </ul>
        </div>
        <article className="prose-reco pb-4">{children}</article>
      </div>
    </>
  );
}

const PROCESSORS: [string, string][] = [
  ["Supabase", "Accounts, and the database for synced cases and chats"],
  ["Trigger.dev", "Running Reco Cloud cases in the background, 24/7"],
  ["Sarvam, or the AI you pick", "The AI model. Sees the case text it needs to write and decide next steps"],
  ["Composio", "Connecting your apps (Gmail, X, LinkedIn, Google Drive) and acting in them when you approve"],
  ["Steel", "The cloud browser that fills web forms and portals"],
  ["TinyFish", "Web search for brand policies, contacts and rules"],
  ["Vercel and Upstash", "Hosting this website and storing the waitlist"],
  ["GitHub", "App downloads and update checks"],
];

export function Privacy() {
  return (
    <Legal
      title="Privacy Policy"
      intro="What Reco handles, where it goes, and how you stay in control. Covers the Mac app, Reco Cloud and this website."
      summary={[
        "We never sell your data, show ads, or train AI on your cases",
        "Your files are never stored on Reco's servers",
        "Your phone, address and PIN are never shown to the AI",
        "Nothing goes to a brand without your approval, unless you allow it",
        "You can delete everything, any time, from Settings",
      ]}
    >
      <h2>Two ways to use Reco</h2>
      <p>
        <strong>Reco Cloud.</strong> Sign in with an account. Your cases and chats sync to Reco's database, so they're on
        any Mac and can keep running 24/7 with your laptop closed. Reco Cloud uses our own keys for the AI model and the
        services below, which act as our processors.
      </p>
      <p>
        <strong>Your own keys.</strong> Everything runs on your Mac. Cases, chats and memory stay on your computer. Your
        keys are encrypted on your Mac (AES-256-GCM, tied to that Mac), and requests go straight to the providers you chose.
      </p>

      <h2>What Reco keeps</h2>
      <ul>
        <li>
          <strong>Account:</strong> your email and sign-in details (Reco Cloud only).
        </li>
        <li>
          <strong>Cases and chats:</strong> what you tell Reco, what it sends, and the replies brands send back.
        </li>
        <li>
          <strong>Memory:</strong> things you ask Reco to remember, like your usual brands.
        </li>
        <li>
          <strong>Private details:</strong> phone, address and PIN, encrypted in a vault. The AI only sees placeholders such
          as {"{{vault.phone}}"}; the real values are filled in as an approved message is sent.
        </li>
      </ul>

      <h2>Your files</h2>
      <p>
        Invoices, photos and documents never go to Reco's servers. Connect Google Drive and they're saved in your own Drive,
        with Reco keeping only links; otherwise they stay on your Mac. When the AI reads a file for a task, it sees that
        file's contents.
      </p>

      <h2>Connected apps</h2>
      <p>
        You connect Gmail, X or LinkedIn through their own sign-in screen. Reco never sees your passwords, and you can
        disconnect any app at any time.
      </p>

      <h2>Who processes your data</h2>
      <p>Each gets only what it needs, under its own security terms. Some process data outside India.</p>
      <dl className="mt-5 grid gap-2">
        {PROCESSORS.map(([name, purpose]) => (
          <div key={name} className="grid gap-1 rounded-[18px] bg-white px-5 py-4 shadow-[0_0_0_1px_rgb(31_29_26/0.05)] sm:grid-cols-[180px_1fr] sm:gap-4">
            <dt className="text-[15px] font-semibold text-ink">{name}</dt>
            <dd className="text-[15px] leading-relaxed text-ink-soft">{purpose}</dd>
          </div>
        ))}
      </dl>
      <p>Brands receive the messages and forms you approve. Public posts are public.</p>

      <h2>Keeping it safe</h2>
      <ul>
        <li>Encrypted connections (HTTPS) everywhere.</li>
        <li>Your own keys stay encrypted on your Mac and are never sent to Reco.</li>
        <li>Every outgoing message waits for your approval by default.</li>
        <li>The code is open source, so anyone can check it.</li>
      </ul>
      <p>If a breach ever affects you, we'll tell you and the authorities as the law requires.</p>

      <h2>Deleting your data</h2>
      <p>In the app, open Settings, then Privacy:</p>
      <ul>
        <li>
          <strong>Delete all data</strong> removes your cases, saved files and memory.
        </li>
        <li>
          <strong>Delete account</strong> removes everything, including your keys and your Reco Cloud account.
        </li>
      </ul>
      <p>
        Both ask you to confirm. Files in your own Drive stay there until you delete them. Or write to <Mail /> and we'll do
        it for you.
      </p>

      <h2>Your rights</h2>
      <p>
        Under India's Digital Personal Data Protection Act, 2023, you can see, correct or erase your data, and raise a
        grievance. Write to <Mail />; we reply within 30 days. You can also go to the Data Protection Board of India.
      </p>

      <h2>This website</h2>
      <p>
        If you join the waitlist we keep your email and join date, only to send your invite and the odd update. Invite codes
        are counted, not linked to you. Your IP is used for under an hour to stop abuse. No ads, trackers, analytics or
        cookies.
      </p>

      <h2>Children, changes and contact</h2>
      <p>
        Reco is for people 18 and over. If this policy changes in a way that matters, we'll update the date and tell you
        first. Questions, requests or grievances: <Mail />.
      </p>
    </Legal>
  );
}

export function Terms() {
  return (
    <Legal
      title="Terms and Conditions"
      intro="The rules for using the Reco website, Mac app and Reco Cloud. Plain words, no tricks."
      summary={[
        "You approve what Reco sends, and you're responsible for it",
        "Use it only for genuine complaints about your own purchases",
        "Reco helps you; it isn't a lawyer and can't guarantee results",
        "Reco Cloud includes AI use up to a daily limit",
        "Indian law applies",
      ]}
    >
      <h2>Early access</h2>
      <p>
        Reco is in early testing. Invite codes are personal, so please don't share them publicly. Features may change or be
        removed, and early access may end.
      </p>

      <h2>Accounts and Reco Cloud</h2>
      <p>
        Keep your sign-in safe and tell us if someone else may be using it. Reco Cloud includes AI use up to a daily limit,
        which may change. With your own keys, those providers bill you directly. We may suspend accounts that break these
        terms or put others at risk.
      </p>

      <h2>Using Reco fairly</h2>
      <ul>
        <li>Reco drafts and, with your approval, sends messages, posts and forms for you. You're responsible for what you approve.</li>
        <li>Only use it for genuine complaints about your own purchases or accounts.</li>
        <li>No false claims, harassment, impersonation, spam, or breaking any law or platform rule. Reco refuses these too.</li>
        <li>You're responsible for the accounts and keys you connect.</li>
      </ul>

      <h2>No legal advice, no guarantees</h2>
      <p>
        Reco is a tool, not a lawyer. It can be wrong about a policy, law or deadline, so check anything important. We can't
        promise a brand will refund, repair, replace or reply.
      </p>

      <h2>Third parties and brands</h2>
      <p>
        Reco works through third-party services (see the <a href="/privacy">Privacy Policy</a>); their availability is
        outside our control. Brand names and logos belong to their owners, and Reco isn't affiliated with any of them.
      </p>

      <h2>The software</h2>
      <p>
        Reco is provided as is. Its source code is published under its own licence. As far as the law allows, we aren't
        liable for indirect losses, or for losses from messages you approved or from third-party services.
      </p>

      <h2>Changes, law and contact</h2>
      <p>
        We may update these terms; the date above shows the latest version. Indian law applies, and disputes go to the
        courts of India. Contact: <Mail />.
      </p>
    </Legal>
  );
}
