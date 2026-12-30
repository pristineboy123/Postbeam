
import type { Metadata } from "next";
import Link from "next/link";
import LegalPage from "@/components/LegalPage";

export const metadata: Metadata = {
  title: "Privacy policy",
  description:
    "How Postbeam handles your data: Google/Apple sign-in (no passwords), connected platform accounts, your videos and captions, payments, cookies and deletion.",
};

export default function PrivacyPage() {
  return (
    <LegalPage
      title="Privacy policy"
      intro={
        <>
          Postbeam helps you upload a video once and schedule or post it to
          YouTube, TikTok, Instagram and Facebook (X and LinkedIn are
          coming soon). This policy explains what data we handle, why, and the
          choices you have. Google sign-in and platform connections are
          live; payments are still being connected, and where that matters
          we say so plainly below.
        </>
      }
      summary={[
        "You sign in with Google (Apple sign-in is coming soon). Postbeam never asks for, sees, or stores a password.",
        "When you connect a platform account, we use that access only to publish the posts you create or schedule, and to read your own post analytics (views, likes, comments) back to your dashboard.",
        "Your videos, titles, captions and hashtags stay yours. We store them only so we can publish them where and when you tell us to.",
        "Payments are handled by Bachs. We never see or store your card number.",
        "We do not sell your personal data, and we do not use advertising cookies.",
        "You can disconnect a platform at any time, and you can ask us to delete your data through Support.",
      ]}
      sections={[
        {
          heading: "Your account and sign-in",
          body: (
            <>
              <p>
                Postbeam accounts are created by signing in with{" "}
                <strong>Google</strong> (Apple sign-in is coming soon). There
                is no Postbeam password — we never ask for one, and you should
                never type your Google password anywhere except on
                Google&apos;s own sign-in screen.
              </p>
              <p>
                From your sign-in provider we receive the basics needed to run
                your account: your name, email address, and profile picture if
                you have one. We use your email for account messages (for
                example, a post failing to publish) and, only if you opt in,
                product updates.
              </p>
              <p>
                Google sign-in is live. An essential cookie keeps you signed
                in securely (see &ldquo;Cookies and local storage&rdquo;
                below).
              </p>
            </>
          ),
        },
        {
          heading: "Connected platform accounts",
          body: (
            <>
              <p>
                To publish for you, you connect your YouTube, TikTok, Instagram,
                Facebook account. Connection happens through each
                platform&apos;s official sign-in (OAuth) — you approve specific
                permissions on the platform&apos;s own screen, and we receive a
                secure access token, never your platform password.{" "}
                <strong>X and LinkedIn are coming soon</strong> and cannot be
                connected yet; this policy will cover them the same way when
                they launch.
              </p>
              <p>We use connected access for two things only:</p>
              <ul>
                <li>
                  <strong>Publishing</strong> — uploading the videos, titles,
                  captions, hashtags and first comments you create, at the
                  time you schedule or when you tap post. We do not post
                  anything you did not create or schedule.
                </li>
                <li>
                  <strong>Analytics reading</strong> — reading performance
                  numbers for your own posts (views, likes or reactions,
                  comments, shares, and saves or reposts where the platform
                  provides them) so your Postbeam dashboard can show how each
                  post did on each platform.
                </li>
              </ul>
              <p>
                We do not read your private messages, your followers&apos;
                private data, or anything beyond the permissions you approved.
                You can disconnect a platform in Postbeam or revoke Postbeam&apos;s
                access in that platform&apos;s own settings at any time;
                disconnecting stops future publishing and analytics reading
                for that account. Posts already published stay on the platform
                unless you delete them there.
              </p>
              <p>
                Platform connections are live: YouTube, TikTok, Facebook,
                Instagram connect through each platform&apos;s official
                OAuth. Facebook Page posting is automatic; Facebook
                profile posts are manual-share packages — the video is
                stored privately for up to 30 days until you mark it
                shared or dismiss it, then it is deleted. Access tokens are stored server-side in encrypted
                form and are never exposed to browser JavaScript.
                Disconnecting in Postbeam, or revoking access in the
                platform&apos;s own settings, stops future publishing and
                analytics reading.
              </p>
            </>
          ),
        },
        {
          heading: "Your videos and post content",
          body: (
            <>
              <p>
                When you create a post we handle the video file you upload and
                the text that goes with it: title, caption, hashtags, first
                comment, the platforms you picked, and the scheduled time. We
                store this so your queue and calendar work and so the post can
                be published at the right moment. Your profile details (name,
                username, bio, timezone, profile picture and public platform
                handles for your link-in-bio page) are stored for the same
                reason.
              </p>
              <p>
                <strong>Your content is yours.</strong> We claim no ownership
                of your videos. We only process and copy them as needed to
                publish them to the platforms you chose, at your direction.
                Deleting a draft or scheduled post removes it from Postbeam;
                it does not delete copies already published on a platform.
              </p>
              <p>
                When you tap Post now, your video passes through
                Postbeam&apos;s servers — or directly from your browser to
                the platform, for TikTok — only to publish it to the
                platforms you chose. Scheduled and manual-share videos are
                kept in Postbeam&apos;s private cloud storage (Cloudflare R2
                or Vercel Blob) only while scheduled, publishing or
                retrying, or while a manual-share package waits. The stored
                video is deleted automatically as soon as a
                post finishes (posted or finally failed after retries),
                when you mark a manual share shared/dismissed, or when the
                manual-share package expires after 30 days. Abandoned
                uploads are swept after 24 hours. The post record and its
                small cover thumbnail remain in your account history until
                you delete the post.
              </p>
            </>
          ),
        },
        {
          heading: "Payments",
          body: (
            <p>
              Paid plans are billed through <strong>Bachs</strong>. Your
              payment details go directly to Bachs on its secure checkout —
              Postbeam never sees or stores your full card number. We keep
              only the billing records we need (plan, billing period,
              invoices and payment status) and Bachs handles payment data
              under its own privacy policy. While Bachs account verification
              is in progress, checkout runs in test mode and no real money
              is taken.
            </p>
          ),
        },
        {
          heading: "Cookies and local storage",
          body: (
            <>
              <p>
                Postbeam uses your browser&apos;s local storage to remember
                things on your device: your dark/light theme choice, your
                profile, posts, plan choice and a referral code if you
                arrived through an invite link. This data stays in your
                browser and you can clear it any time in your browser
                settings.
              </p>
              <p>
                Essential cookies keep you signed in and hold your encrypted
                platform connections. We do not use advertising or
                cross-site tracking cookies, and we do not sell data to
                advertisers.
              </p>
            </>
          ),
        },
        {
          heading: "How we use and share data",
          body: (
            <>
              <p>
                We use your data to run Postbeam: signing you in, storing your
                queue, publishing your posts, showing your analytics, billing
                your plan, keeping the service secure, and answering support
                requests. We do not sell your personal data.
              </p>
              <p>We share data only with the services needed to run Postbeam:</p>
              <ul>
                <li>Google, for sign-in (Apple sign-in is coming soon).</li>
                <li>
                  The platforms you connect (YouTube, TikTok, Instagram,
                  Facebook — later X and LinkedIn), to publish your posts and
                  read your analytics.
                </li>
                <li>Bachs, for subscription payments.</li>
                <li>
                  Our hosting and infrastructure providers, who process data on
                  our instructions.
                </li>
              </ul>
              <p>
                We may also disclose data if the law requires it, or to protect
                Postbeam, our users, or the public from harm or abuse.
              </p>
            </>
          ),
        },
        {
          heading: "Keeping and deleting your data",
          body: (
            <>
              <p>
                We keep your account and post data while your account is
                active. You can delete drafts and scheduled posts yourself in
                the app, and disconnect platform accounts at any time.
              </p>
              <p>
                When you disconnect a connected account, we delete its stored
                access tokens and any stored data received through that
                platform&apos;s API — including stored YouTube API data and
                authorized tokens — within 7 days of disconnection.
              </p>
              <p>
                To delete your Postbeam account and its data, contact us
                through <Link href="/support">Support</Link> and we will
                delete it — including stored content, stored YouTube API
                data and connected-account tokens — within 7 days of your
                request, except records we must keep by law (for example,
                tax invoices once billing launches). Deleting
                your Postbeam account does not delete posts already published
                on YouTube, TikTok, Instagram or Facebook; those live on the
                platforms and are yours to remove there.
              </p>
              <p>
                Data stored in your browser is deleted by clearing
                your browser&apos;s site data for Postbeam.
              </p>
            </>
          ),
        },
        {
          heading: "Security",
          body: (
            <p>
              We protect data with encrypted connections (HTTPS), keep platform
              access tokens server-side in encrypted form, and limit who
              can access production systems. No service can promise perfect
              security, but because Postbeam has no passwords, there is no
              Postbeam password database to leak — your Google account
              security (including two-factor authentication) protects your
              sign-in.
            </p>
          ),
        },
        {
          heading: "Your choices and rights",
          body: (
            <p>
              You can view and edit your profile in the app, disconnect
              platforms, turn notification preferences on or off, and ask us
              through <Link href="/support">Support</Link> to access, correct,
              export or delete your personal data. Depending on where you
              live, you may have additional legal rights over your data; we
              will honour valid requests. Postbeam is not directed at children
              under 13, and you must meet each connected platform&apos;s own
              age requirements.
            </p>
          ),
        },
        {
          heading: "Changes to this policy",
          body: (
            <p>
              As Postbeam grows — platform connections, billing, X
              launching — we will update this policy and change the
              effective date at the top. For significant changes we will
              announce them in the app or by email before they take effect.
            </p>
          ),
        },
        {
          heading: "Contact us",
          body: (
            <p>
              Questions about privacy, or a data request? Reach us through{" "}
              <Link href="/support">Support</Link> and we will get back to you.
              You can also check the <Link href="/status">status page</Link>{" "}
              for what is live and what is still being connected.
            </p>
          ),
        },
      ]}
    />
  );
}
