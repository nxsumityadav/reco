import type { ReactNode } from "react";
import { SUPPORT_EMAIL } from "@/lib";

const UPDATED = "20 November 2026";
const Mail = () => <a href={`mailto:${SUPPORT_EMAIL}`}>{SUPPORT_EMAIL}</a>;

function Legal({ title, children }: { title: string; children: ReactNode }) {
  return (
    <article className="prose-reco mx-auto max-w-2xl px-5 pt-14 sm:px-8 sm:pt-20">
      <h1 className="font-serif text-[40px] leading-tight font-semibold tracking-[-0.02em] sm:text-[48px]">{title}</h1>
      <p className="mt-3 text-[14px]">Last updated {UPDATED}</p>
      {children}
    </article>
  );
}

export function Privacy() {
  return (
    <Legal title="Privacy Policy">
      <p className="mt-8">
        Reco is a Mac app that helps you get warranties, refunds and cancellations honoured. This policy covers this website
        and the Reco app. In short: we collect as little as we can, your cases stay on your Mac, and nothing is sold.
      </p>

      <h2>This website</h2>
      <ul>
        <li>
          <strong>Waitlist.</strong> If you join, we store your email address and the time you joined. We use it only to send
          you an invite and occasional updates about Reco. Every email lets you opt out.
        </li>
        <li>
          <strong>Invite codes.</strong> When you enter a code, we check it and count how often each code is used. We don't
          link codes to your identity.
        </li>
        <li>
          <strong>Abuse protection.</strong> Your IP address is used briefly to limit repeated requests, then expires within
          an hour.
        </li>
        <li>
          <strong>Hosting.</strong> The site runs on Vercel, and waitlist emails are stored with Upstash (Redis). They process
          data for us under their own privacy terms. Like most hosts, Vercel keeps short-lived request logs.
        </li>
        <li>No ads, no tracking pixels, no third-party analytics, no cookies.</li>
      </ul>

      <h2>The Reco app</h2>
      <ul>
        <li>
          <strong>Your cases stay on your Mac.</strong> Conversations, documents, memory and settings are stored locally. We
          don't run a server that receives them.
        </li>
        <li>
          <strong>Your keys stay on your Mac.</strong> API keys you add are stored encrypted on your computer.
        </li>
        <li>
          <strong>Services you choose.</strong> To do its work, Reco sends the parts of a case it needs to the services you
          set up: the AI provider you pick (for example Google Gemini, OpenAI, Anthropic, OpenRouter, Sarvam or OpenCode), a
          web search provider, and Composio when you connect accounts like Gmail, X or LinkedIn. Each handles that data
          under its own privacy policy.
        </li>
        <li>
          <strong>Messages you approve.</strong> When you approve an email, post or form, it's sent from your own account to
          the brand or site you chose. Public posts are public.
        </li>
        <li>
          <strong>Updates.</strong> The app checks GitHub for new versions, which shares your IP address and app version with
          GitHub.
        </li>
        <li>The app doesn't currently send usage analytics. If that changes, we'll update this page first and you'll be able to turn it off.</li>
      </ul>

      <h2>Your choices</h2>
      <p>
        You can ask us to show, correct or delete your waitlist entry at any time by writing to <Mail />. We'll reply within
        30 days. If you're in India, you have these rights under the Digital Personal Data Protection Act, 2023. To remove
        everything the app holds, delete it and its data folder from your Mac.
      </p>

      <h2>Children</h2>
      <p>Reco isn't meant for anyone under 18, and we don't knowingly collect their data.</p>

      <h2>Changes</h2>
      <p>If this policy changes in a way that matters, we'll update the date above and tell people on the waitlist.</p>

      <h2>Contact</h2>
      <p>
        Questions or requests about privacy: <Mail />.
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
          You're responsible for the accounts and API keys you connect, and for any charges from the AI or other providers you
          choose.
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
