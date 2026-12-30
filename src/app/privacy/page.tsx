import { pageCard, pageMeta } from "@/lib/site-meta";
import { SiteHeader } from "@/components/SiteHeader";

export const metadata = pageMeta({
  title: "Privacy",
  description: "What Priors stores, what it measures, and how to have your data removed.",
  path: "/privacy",
  image: pageCard("privacy", "Privacy at Priors"),
});

const UPDATED = "December 30, 2026";

export default function PrivacyPage() {
  return (
    <main className="min-h-screen">
      <SiteHeader />
      <article className="max-w-[720px] mx-auto px-8 py-12 grid gap-7 text-[15px] leading-[1.7] text-ink-2">
        <div>
          <h1 className="text-[36px] text-ink mb-2">Privacy</h1>
          <p className="cap">Last updated {UPDATED}</p>
        </div>
        <p>
          Priors (mypriors.com) lets you weight AI benchmarks into your own index. You can use it without an account.
          This page explains what we collect and why.
        </p>
        <section className="grid gap-2">
          <h2 className="text-[22px] text-ink">Without an account</h2>
          <p>
            Your indices live in the page address and in your browser&rsquo;s local storage (your lineup, focus, and
            chart preferences). You can rank, explore and share without signing in.
          </p>
          <p>
            We use completed rankings to improve starting mixes and score PriorsBench. We store the model order, focus,
            benchmark weights and fit. The public voting data includes the order, focus and time. We keep names, email
            addresses and accounts off these records.
          </p>
          <p>
            To limit repeat votes, we set a random cookie for 24 hours. We keep a hash of that cookie and a daily hash
            of your network address in a separate table for 24 hours. We don&rsquo;t save your IP address with your
            vote.
          </p>
        </section>
        <section className="grid gap-2">
          <h2 className="text-[22px] text-ink">With an account</h2>
          <p>
            Sign-in is handled by Clerk. If you sign in with Google, we receive your name, email address, and profile
            picture. We use them to create your public page at mypriors.com/&lt;handle&gt; and show your name and
            picture there. We store your handle, display name, avatar, bio, links, indices, page sections, theme,
            benchmark imports, and a hashed agent token, which lets your own agent edit your page. If you sign in with
            Google, your browser also remembers which Google account you used, so we can sign you back in when your
            session ends. Signing out clears it.
          </p>
          <p>Your public page and its share cards are visible to anyone. Your email address is never shown publicly.</p>
        </section>
        <section className="grid gap-2">
          <h2 className="text-[22px] text-ink">Requests</h2>
          <p>
            When you send a bug report or a request, we store what you wrote, the files you attached, the link and
            contact if you gave them, and your handle if you are signed in. A bug report also records your browser, your
            screen size and the Priors page you came from. To limit abuse, an uploaded file is counted against a
            scrambled form of the network address it came from; the address itself is not kept. Only Adam reads
            requests. They are never shown to other visitors.
          </p>
        </section>
        <section className="grid gap-2">
          <h2 className="text-[22px] text-ink">The assistant</h2>
          <p>
            When you ask the search bar a question it can&rsquo;t answer by itself, your message, the recent
            conversation and any pictures or files you attached go to OpenAI, or to OpenRouter when OpenAI is
            unavailable, to write the answer. We don&rsquo;t keep them. The conversation stays in your browser until you
            clear it.
          </p>
        </section>
        <section className="grid gap-2">
          <h2 className="text-[22px] text-ink">Service providers</h2>
          <p>
            We use Vercel (hosting), Clerk (authentication), Convex (database), PostHog (product analytics), and
            Cloudflare (our own copy of the analytics). They process data only to run Priors. The benchmarks directory
            loads publisher site icons from Google, which sees your IP address when it serves them. We do not sell
            personal data, show ads, or use third-party advertising trackers.
          </p>
        </section>
        <section className="grid gap-2">
          <h2 className="text-[22px] text-ink">Usage analytics</h2>
          <p>
            We use PostHog to see how Priors is used: pages viewed, buttons clicked, page speed, errors, and recordings
            of some sessions (text you type is masked). We also count what people look up in search, so we can add what
            is missing. Questions to the assistant are not recorded. This tells us which features help and where people
            get stuck. If you sign in, we link these to your account ID and name. We leave out your email address. We
            also keep our own copy of these events, without the recordings, for 180 days. Blocking or clearing cookies
            for mypriors.com stops it.
          </p>
        </section>
        <section className="grid gap-2">
          <h2 className="text-[22px] text-ink">Your choices</h2>
          <p>
            You can edit your page at any time, and delete it for good under Theme &amp; settings on the page: that
            removes the page, its imported benchmarks and its images. To delete your sign-in account as well, email{" "}
            <a className="text-indigo" href="mailto:adamholter@gmail.com">
              adamholter@gmail.com
            </a>{" "}
            from the address you signed in with, and we will remove it. Clearing your browser storage removes the local
            preferences above.
          </p>
        </section>
        <section className="grid gap-2">
          <h2 className="text-[22px] text-ink">Contact</h2>
          <p>
            Questions:{" "}
            <a className="text-indigo" href="mailto:adamholter@gmail.com">
              adamholter@gmail.com
            </a>
            .
          </p>
        </section>
      </article>
    </main>
  );
}
