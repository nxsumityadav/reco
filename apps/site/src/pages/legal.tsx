import type { ReactNode } from "react";
import { SUPPORT_EMAIL } from "@/lib";

const UPDATED = "20 November 2026";
const Mail = () => <a href={`mailto:${SUPPORT_EMAIL}`}>{SUPPORT_EMAIL}</a>;

function Legal({ title, children }: { title: string; children: ReactNode }) {
  return (
    <article className="prose-reco mx-auto max-w-2xl px-5 pt-[150px] sm:px-8 sm:pt-[180px]">
      <h1 className="display text-[44px] sm:text-[56px]">{title}</h1>
      <p className="mt-3 text-[14px]">Last updated {UPDATED}</p>
      {children}
    </article>
  );
}

const PROCESSORS: [string, string][] = [
  ["Supabase", "Reco Cloud accounts and the database that holds synced cases and chats."],
  ["Trigger.dev", "Running Reco Cloud cases in the background, so they keep going 24/7."],
  ["Sarvam, or the AI provider you pick", "The AI model. It receives the case text it needs to write messages and decide next steps."],
  ["Composio", "Connecting your apps, such as Gmail, X, LinkedIn and Google Drive, and acting in them when you approve."],
  ["Steel", "The cloud browser Reco uses to fill web forms and portals."],
  ["TinyFish", "Web search, to look up brand policies, contacts and rules."],
  ["Vercel and Upstash", "Hosting this website, and storing the waitlist (Upstash Redis)."],
  ["GitHub", "App downloads and update checks."],
];

export function Privacy() {
  return (
    <Legal title="Privacy Policy">
      <p className="mt-8">
        Reco is a personal agent that helps you get refunds, warranties, cancellations and compensation from brands. This
        policy explains what data Reco handles, where it goes, and how you stay in control. It covers the Reco Mac app, Reco
        Cloud and this website.
      </p>
      <ul>
        <li>We never sell your data, show you ads, or use your cases to train AI models.</li>
        <li>Your files are never stored on Reco's servers.</li>
        <li>Your phone number, address and PIN code are never shown to the AI.</li>
        <li>Nothing is sent to a brand without your approval, unless you choose to give Reco more freedom.</li>
      </ul>

      <h2>Two ways to use Reco</h2>
      <p>
        <strong>Reco Cloud.</strong> You sign in with an account. Your cases and chats sync to Reco's database so they're
        there on any Mac, and cases can keep running 24/7 in the cloud, even with your laptop closed. Reco Cloud uses
        Reco's own keys for the AI model (Sarvam, with a daily usage limit), for connecting your apps (Composio), for the
        cloud browser (Steel) and for web search (TinyFish). Those providers act as our processors, listed below.
      </p>
      <p>
        <strong>Your own keys.</strong> You add your own AI and service keys, and everything runs on your Mac. Your cases,
        chats and memory stay on your computer. Your keys are stored encrypted on your Mac (AES-256-GCM, tied to that
        Mac), and calls go straight from your Mac to the providers you chose, under their own privacy terms.
      </p>

      <h2>What Reco collects</h2>
      <ul>
        <li>
          <strong>Account.</strong> With Reco Cloud, your email address and sign-in details, held by Supabase.
        </li>
        <li>
          <strong>Cases and chats.</strong> What you tell Reco about a problem, the messages it drafts and sends, replies
          from brands, and the case timeline. With Reco Cloud these sync to Reco's database; with your own keys they stay on
          your Mac.
        </li>
        <li>
          <strong>Memory.</strong> Things you ask Reco to remember, such as your usual brands or preferences, stored the
          same way as your cases.
        </li>
        <li>
          <strong>Private details.</strong> Your phone number, address and PIN code, kept encrypted in a vault. The AI only
          ever sees placeholders like {"{{vault.phone}}"}; Reco fills in the real values only when an approved email or form
          is actually sent.
        </li>
      </ul>

      <h2>Your files</h2>
      <p>
        Invoices, photos and documents are never stored on Reco's servers. If you connect a storage app such as Google
        Drive (through Composio), case files are saved there, in your own account, and Reco keeps only links to them.
        Otherwise your files stay on your Mac. When the AI needs to read a file to work on a case, the relevant contents
        are sent to the AI provider for that task.
      </p>

      <h2>Connected apps</h2>
      <p>
        When you connect Gmail, X, LinkedIn or another app, you sign in with that app through Composio's OAuth screen. Reco
        never sees or stores your app passwords. You can disconnect any app at any time in Reco or in the app's own
        security settings.
      </p>

      <h2>Who processes your data</h2>
      <p>
        Reco relies on these third-party processors. Each receives only what it needs for its job and handles it under its
        own security and privacy terms. Some of them process data outside India.
      </p>
      <ul>
        {PROCESSORS.map(([name, purpose]) => (
          <li key={name}>
            <strong>{name}.</strong> {purpose}
          </li>
        ))}
      </ul>
      <p>
        Brands and sites receive the emails, posts and forms you approve. Public posts on X or LinkedIn are public.
      </p>

      <h2>How we keep it safe</h2>
      <ul>
        <li>Data travels over encrypted connections (HTTPS).</li>
        <li>Keys you bring are encrypted on your Mac and never sent to Reco.</li>
        <li>Private details are encrypted and kept out of the AI's view.</li>
        <li>Every outgoing message waits for your approval by default.</li>
        <li>Reco's code is open source, so anyone can check how it handles data.</li>
      </ul>
      <p>
        No system is perfectly secure. If we learn of a breach that affects you, we'll tell you and the authorities as the
        law requires.
      </p>

      <h2>Deleting your data</h2>
      <p>In the app, go to Settings, then Privacy:</p>
      <ul>
        <li>
          <strong>Delete all data</strong> removes your cases, files Reco saved, and memory.
        </li>
        <li>
          <strong>Delete account</strong> removes everything, including your keys and your Reco Cloud account.
        </li>
      </ul>
      <p>
        Both ask you to confirm first. Files in a storage app you connected stay in your own account until you delete them
        there. You can also write to <Mail /> and we'll delete your data for you.
      </p>

      <h2>Your rights</h2>
      <p>
        Under India's Digital Personal Data Protection Act, 2023, you can ask to see the personal data we hold about you,
        correct it, or have it erased, and you can raise a grievance about how we handle it. Write to <Mail />; we aim to
        reply within 30 days. If you're not satisfied, you can take a complaint to the Data Protection Board of India.
      </p>

      <h2>This website</h2>
      <ul>
        <li>
          <strong>Waitlist.</strong> If you join, we store your email and the time you joined (with Upstash, via Vercel). We
          use it only to send your invite and occasional updates, and every email lets you opt out.
        </li>
        <li>
          <strong>Invite codes.</strong> We check the code and count how often each is used. We don't link codes to you.
        </li>
        <li>
          <strong>Abuse protection.</strong> Your IP address is used briefly to limit repeated requests, then expires within
          an hour. Vercel keeps short-lived request logs, like most hosts.
        </li>
        <li>No ads, tracking pixels, third-party analytics or cookies on this site.</li>
      </ul>

      <h2>Children</h2>
      <p>Reco isn't meant for anyone under 18, and we don't knowingly collect their data.</p>

      <h2>Changes</h2>
      <p>
        If this policy changes in a way that matters, we'll update the date above and tell you in the app or by email before
        the change applies.
      </p>

      <h2>Contact</h2>
      <p>
        For privacy or security questions, requests or grievances: <Mail />.
      </p>
    </Legal>
  );
}

export function Terms() {
  return (
    <Legal title="Terms and Conditions">
      <p className="mt-8">
        These terms apply when you use this website or the Reco app. By using either, you agree to them. If you don't agree,
        please don't use Reco.
      </p>

      <h2>Early access</h2>
      <p>
        Reco is in early testing. Invites are personal; please don't share your code publicly. Features may change, break or
        be removed, and we may end early access at any time.
      </p>

      <h2>Accounts and Reco Cloud</h2>
      <p>
        Reco Cloud needs an account; keep your sign-in details safe and tell us if you think someone else is using it.
        Reco Cloud includes AI usage up to a daily limit, which may change as we learn what's fair. You can also use Reco
        with your own keys, in which case the providers you choose bill you directly. We may suspend accounts that break
        these terms or put others at risk.
      </p>

      <h2>What Reco does, and what you're responsible for</h2>
      <ul>
        <li>
          Reco drafts and, with your approval, sends messages, posts and forms on your behalf. You decide what's sent, and you
          are responsible for what you approve.
        </li>
        <li>
          Only use Reco for genuine complaints about your own purchases or accounts. Don't use it to make false claims,
          harass people, impersonate anyone, spam, or break any law or a platform's rules.
        </li>
        <li>
          You're responsible for the accounts and API keys you connect, and for any charges from providers you use with your
          own keys.
        </li>
        <li>
          Reco works through third-party services (listed in our <a href="/privacy">Privacy Policy</a>). Their availability
          and terms are outside our control.
        </li>
      </ul>

      <h2>No legal advice, no guaranteed outcome</h2>
      <p>
        Reco is a tool, not a lawyer. It can be wrong about a policy, a law or a deadline, so check anything important. We
        can't promise that a brand will refund, repair, replace or reply.
      </p>

      <h2>Brands</h2>
      <p>
        Brand names and logos shown on this site and in the app belong to their owners. Reco isn't affiliated with, endorsed
        by or acting for any of them.
      </p>

      <h2>The software</h2>
      <p>
        Reco is provided as is, without warranties of any kind. Its source code is published under its own licence, which
        governs copying and modifying it. To the extent the law allows, we aren't liable for indirect or consequential
        losses, or for losses caused by messages you approved or by third-party services.
      </p>

      <h2>Changes and law</h2>
      <p>
        We may update these terms; the date above shows the latest version. These terms are governed by the laws of India,
        and disputes go to the courts of India.
      </p>

      <h2>Contact</h2>
      <p>
        <Mail />
      </p>
    </Legal>
  );
}
