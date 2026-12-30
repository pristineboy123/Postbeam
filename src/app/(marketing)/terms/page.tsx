
import type { Metadata } from "next";
import Link from "next/link";
import LegalPage from "@/components/LegalPage";

export const metadata: Metadata = {
  title: "Terms of service",
  description:
    "The rules for using Postbeam: Google/Apple sign-in, plans and pricing, your content, platform rules, scheduling, cancellation and support.",
};

export default function TermsPage() {
  return (
    <LegalPage
      title="Terms of service"
      intro={
        <>
          These terms are the agreement between you and Postbeam when you use
          the service. Google sign-in and platform connections are live;
          payments are still being wired up, so some features described here
          switch on in phases — we say so where it matters. By using Postbeam you agree to these terms and to
          our <Link href="/privacy">privacy policy</Link>.
        </>
      }
      summary={[
        "Postbeam lets you upload a video once and schedule or post it to YouTube, TikTok, Instagram and Facebook. X and LinkedIn are coming soon.",
        "You sign in with Google (Apple sign-in is coming soon) — there are no Postbeam passwords.",
        "Plans: Free, Starter $8/month ($1 for your first month), Creator $21/month, Pro $50/month. Yearly billing is 40% off. Cancel anytime.",
        "Your videos are yours. You give us permission to publish them only where and when you tell us to.",
        "You must follow each platform's own rules, and only post content you have the rights to post.",
        "Scheduling is best-effort: platforms can delay, restrict or remove posts, and we cannot guarantee views.",
      ]}
      sections={[
        {
          heading: "The service",
          body: (
            <>
              <p>
                Postbeam is a scheduling and publishing tool for video
                creators. You upload a video, write one title and caption, pick
                your platforms, and either post instantly or schedule it for a
                set date and time. Postbeam prepares the post for each
                platform, keeps your queue and calendar, suggests posting
                times, titles and hashtags, and — once your channels are
                connected — shows your posts&apos; analytics in one dashboard.
              </p>
              <p>
                The live platforms are <strong>YouTube, TikTok, Instagram,
                Facebook</strong>. <strong>X and LinkedIn are coming
                soon</strong>: they are shown in the app with a &ldquo;coming
                soon&rdquo; badge, are locked, cannot be posted to yet, and are not part of
                any plan until they launch (Pro will include both at
                launch).
              </p>
              <p>
                YouTube, TikTok and Facebook Page publishing are live through each
                platform&apos;s official API once you connect and approve.
                Facebook personal profiles cannot be auto-posted by apps
                (Meta removed that permission), so Postbeam prepares a
                manual share you post yourself; it is not marked posted
                until you confirm.
                Instagram publishing opens after Meta App Review. Until a
                platform&apos;s review approves Postbeam, that platform may
                limit posts (for example, private-only) or limit who can
                connect — Postbeam shows the platform&apos;s own message
                rather than pretending a post went live. Features may change
                as Postbeam grows.
              </p>
            </>
          ),
        },
        {
          heading: "Your account",
          body: (
            <>
              <p>
                You create an account by signing in with{" "}
                <strong>Google</strong> (Apple sign-in is coming soon).
                Postbeam has no passwords of its own. You are responsible for
                keeping your Google account secure and for everything that happens
                under your Postbeam account. Give accurate profile information,
                and tell us through <Link href="/support">Support</Link> if you
                believe your account has been used without your permission.
              </p>
              <p>
                You must be old enough to use Postbeam and each platform you
                connect under their rules, and you may only connect platform
                accounts that you own or are authorised to manage.
              </p>
            </>
          ),
        },
        {
          heading: "Plans, pricing and billing",
          body: (
            <>
              <ul>
                <li>
                  <strong>Free</strong> — $0. YouTube posting, 10 scheduled
                  posts a month, 1 connected account.
                </li>
                <li>
                  <strong>Starter</strong> — $8/month. YouTube + TikTok, 100
                  scheduled posts a month, 2 connected accounts. New members
                  on monthly billing pay <strong>$1 for the first month</strong>,
                  then $8/month.
                </li>
                <li>
                  <strong>Creator</strong> — $21/month. All 4 video platforms,
                  unlimited scheduled posts and connected accounts.
                </li>
                <li>
                  <strong>Pro</strong> — $50/month. All 4 video
                  platforms plus pro
                  features; X and LinkedIn included when they launch.
                </li>
              </ul>
              <p>
                Yearly billing is <strong>40% off</strong> the monthly price
                (billed once a year). Prices are in US dollars and may change;
                we will give notice before a price change affects your renewal.
              </p>
              <p>
                Payments are processed by <strong>Bachs</strong>. Paid plans
                renew automatically until you cancel; cancelling stops the
                next renewal and you keep the plan until the end of the paid
                period. Taxes may apply depending on where you live. While
                Bachs account verification is in progress, checkout runs in
                test mode and no real charges are taken.
              </p>
            </>
          ),
        },
        {
          heading: "Your content",
          body: (
            <>
              <p>
                <strong>You own your videos and everything you write in
                Postbeam.</strong> By creating a post you give Postbeam a
                limited permission to store, copy, format and publish that
                content to the platforms you select, at the times you set —
                nothing more. We do not claim ownership and we do not use your
                content for advertising.
              </p>
              <p>
                You are responsible for your content: only upload videos,
                music, images and text you have the rights to publish, and make
                sure your posts follow the law and each platform&apos;s rules
                (including copyright, advertising disclosure and community
                guidelines). If a platform removes or restricts your post, that
                is between you and the platform, though we will help where we
                reasonably can.
              </p>
            </>
          ),
        },
        {
          heading: "Platform rules and connections",
          body: (
            <>
              <p>
                Postbeam connects to YouTube, TikTok, Instagram and Facebook
                through their official APIs and your approved permissions. Your
                use of those platforms is governed by their own terms, and they
                can change their APIs, limits or rules at any time — which may
                affect what Postbeam can publish or read. Some accounts cannot
                schedule through a platform&apos;s API at all; where that
                happens we will tell you rather than silently failing. You can
                disconnect a platform at any time, which stops future publishing
                to it.
              </p>
              <p>
                By using Postbeam to connect to or publish on YouTube, you
                agree to be bound by the{" "}
                <a
                  className="underline"
                  href="https://www.youtube.com/t/terms"
                  target="_blank"
                  rel="noreferrer"
                >
                  YouTube Terms of Service
                </a>
                .
              </p>
            </>
          ),
        },
        {
          heading: "Scheduling — best effort, honestly",
          body: (
            <p>
              We work hard to publish at the exact time you set, but scheduling
              is <strong>best-effort</strong>: platform outages, API limits,
              expired connections, content reviews or your account&apos;s
              standing on a platform can delay or prevent a post. Best-time,
              title and hashtag suggestions are guidance based on general
              patterns and your Postbeam history — they are not a guarantee of
              views, reach or income. Please check important posts went live
              as expected.
            </p>
          ),
        },
        {
          heading: "Acceptable use",
          body: (
            <>
              <p>You agree not to use Postbeam to:</p>
              <ul>
                <li>
                  Post illegal, infringing, deceptive or harmful content, or
                  impersonate someone else.
                </li>
                <li>
                  Spam platforms, artificially inflate views or engagement, or
                  break a platform&apos;s rules through Postbeam.
                </li>
                <li>
                  Connect accounts you do not own or manage, or share your
                  account to get around plan limits.
                </li>
                <li>
                  Probe, overload, scrape or interfere with Postbeam&apos;s
                  systems, or try to access another member&apos;s data.
                </li>
              </ul>
              <p>
                We may suspend or close accounts that break these rules,
                especially where a platform or the law requires it.
              </p>
            </>
          ),
        },
        {
          heading: "Referrals",
          body: (
            <p>
              If you join through another member&apos;s invite link and
              subscribe to the Creator or Pro plan, the member
              who invited you earns <strong>1 month free</strong> at the
              plan one tier below yours: the Creator plan earns them a
              Starter plan free, and the Pro plan earns them a
              Creator plan free. A Starter subscription earns the inviter
              no reward. If they are already on a higher plan, that
              one reward month extends their current plan instead of
              downgrading them. The inviter earns the free month once per
              friend, on that friend&apos;s first subscription. Renewals
              don&apos;t earn another reward. One free month at a time:
              even if 10 friends subscribe in the same month, the inviter
              earns one reward month — extra invites during an active
              reward month don&apos;t bank or stack extra months. After it
              ends, a new friend&apos;s first subscription can earn them
              another.
              Referral rewards cannot be exchanged
              for cash, and may be withdrawn for abuse (for example, inviting
              yourself). Rewards apply automatically to the inviter&apos;s
              account for 30 days.
            </p>
          ),
        },
        {
          heading: "Cancelling and refunds",
          body: (
            <p>
              You can <strong>cancel anytime</strong> from the{" "}
              <Link href="/billing">billing page</Link>. Cancelling stops the
              next renewal; your paid features keep working until the end of
              the period you already paid for, and your account continues on
              the Free plan. Scheduled posts beyond Free limits may need to be
              reduced. Cancelling does not refund the current paid period.
              Duplicate charges, charges after cancellation and other genuine
              billing errors are refunded, and other refund requests are
              reviewed case by case — see the{" "}
              <Link href="/refunds">refund policy</Link>. Contact{" "}
              <Link href="/support">Support</Link> or{" "}
              <a href="mailto:postbeamhq@gmail.com">postbeamhq@gmail.com</a>{" "}
              about a charge. Nothing in these terms removes refund rights
              you have under consumer law where you live.
            </p>
          ),
        },
        {
          heading: "Availability and changes",
          body: (
            <p>
              Postbeam is provided &ldquo;as is&rdquo;, especially during the
              preview. We may update, pause or discontinue features, and we do
              not guarantee the service will always be available or error-free.
              To the extent the law allows, Postbeam is not liable for lost
              views, revenue or data caused by platform outages, API changes or
              preview limitations, and our total liability is limited to the
              amount you paid us in the 12 months before the claim. Nothing
              here limits liability that cannot legally be limited.
            </p>
          ),
        },
        {
          heading: "Ending your account",
          body: (
            <p>
              You can stop using Postbeam at any time and ask us through{" "}
              <Link href="/support">Support</Link> to delete your account and
              data, as described in the{" "}
              <Link href="/privacy">privacy policy</Link>. We may suspend or
              end accounts that break these terms or a platform&apos;s rules.
              Ending your Postbeam account does not delete posts already
              published on the platforms.
            </p>
          ),
        },
        {
          heading: "Changes to these terms and contact",
          body: (
            <p>
              We will update these terms as Postbeam launches new pieces
              (platform connections, billing, X) and change
              the effective date at the top. For significant changes we will
              announce them in the app or by email, and continuing to use
              Postbeam after a change means you accept the updated terms.
              Questions? Email{" "}
              <a href="mailto:postbeamhq@gmail.com">postbeamhq@gmail.com</a>,
              reach us through <Link href="/support">Support</Link>, or see
              the <Link href="/contact">contact page</Link> — and the{" "}
              <Link href="/status">status page</Link> for what is live today.
            </p>
          ),
        },
      ]}
    />
  );
}
