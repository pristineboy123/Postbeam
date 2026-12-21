/**
 * (marketing)/security/page.tsx — the Security page, at
 * "/security". Public page using the LegalPage shell.
 *
 * Plain-English explanation of how accounts stay safe: Google/
 * Apple sign-in (no Postbeam passwords), platform tokens kept
 * server-side, least-privilege permissions, Stripe for cards,
 * data export/deletion — plus an honest note on what is still
 * preview today.
 */

import type { Metadata } from "next";
import LegalPage from "@/components/LegalPage";

export const metadata: Metadata = {
  title: "Security",
  description:
    "How Postbeam protects your account: Google/Apple sign-in, no passwords, server-side platform tokens, least-privilege permissions and Stripe payments.",
};

export default function SecurityPage() {
  return (
    <LegalPage
      title="Security"
      intro={
        <>
          Your channels are your livelihood, so Postbeam is built to hold as
          little sensitive data as possible — and to protect what it must
          hold. Here is exactly how, in plain English.
        </>
      }
      summary={[
        "Sign-in is Google or Apple only. Postbeam has no passwords, so there is no Postbeam password to leak, guess or reuse.",
        "Platform access tokens live on the server, never in your browser, and are never shown to anyone.",
        "Postbeam asks each platform only for the permissions it needs to post and read your stats — nothing more, and you can revoke access anytime.",
        "Card payments go through Stripe. Your card number never touches Postbeam's servers.",
        "You can export your data anytime from Profile, and ask us to delete your account through Support.",
      ]}
      sections={[
        {
          heading: "Sign-in: Google or Apple, no passwords",
          body: (
            <>
              <p>
                Postbeam accounts sign in with <strong>Google or Apple</strong>{" "}
                only. There is no Postbeam password to create, remember,
                change or reset — so there is no password database for anyone
                to steal. Your sign-in security (including two-factor
                authentication) is handled by Google or Apple, the same
                protection you already use for your email.
              </p>
              <p>
                We strongly recommend turning on two-factor authentication
                (2FA) for the Google or Apple account you sign in with.
              </p>
            </>
          ),
        },
        {
          heading: "Platform tokens stay on the server",
          body: (
            <>
              <p>
                When you connect YouTube, TikTok, Instagram or Facebook, the
                platform gives Postbeam an <strong>access token</strong> — a
                digital key that lets Postbeam post on your behalf. Those
                tokens are stored <strong>server-side only</strong>, encrypted
                at rest, and are <strong>never</strong> sent to or stored in
                your browser. Nobody at Postbeam can see or copy your token,
                and it is never shared with other members.
              </p>
              <p>
                Postbeam never asks for your platform passwords. Connection
                always happens on the platform&apos;s own sign-in page
                (OAuth), so your password stays between you and the platform.
              </p>
            </>
          ),
        },
        {
          heading: "Least-privilege permissions",
          body: (
            <>
              <p>
                For every platform, Postbeam requests only the permissions it
                needs: publish the videos you schedule, and read basic stats
                (views, likes, comments) for your analytics. We do not ask to
                read your private messages, change your account settings, or
                act on channels you did not connect.
              </p>
              <p>
                You stay in control: disconnect a platform inside Postbeam, or
                revoke Postbeam&apos;s access from the platform&apos;s own
                settings page, and the token stops working immediately.
              </p>
            </>
          ),
        },
        {
          heading: "Payments through Stripe",
          body: (
            <p>
              Paid plans are billed by <strong>Stripe</strong>, one of the
              world&apos;s largest payment processors. Your card details are
              entered on Stripe&apos;s secure checkout and{" "}
              <strong>never touch Postbeam&apos;s servers</strong> — we only
              receive confirmation that a payment succeeded, plus the last
              four digits for your receipts.
            </p>
          ),
        },
        {
          heading: "Your data: export and deletion",
          body: (
            <>
              <p>
                You can download a copy of your Postbeam data (profile, posts,
                plan, templates and support tickets) anytime from{" "}
                <strong>Profile → Export my data</strong>. To delete your
                account and its data, contact us through Support and we will
                confirm once it is done.
              </p>
              <p>
                We do not sell member data, and we do not use advertising or
                tracking cookies. See the privacy policy for the full detail.
              </p>
            </>
          ),
        },
        {
          heading: "Honest note: what is still preview",
          body: (
            <p>
              Postbeam is currently in preview. Sign-in, payments and platform
              publishing are being connected, so today your posts, profile and
              plan live in <strong>your own browser</strong> — nothing is
              uploaded to a Postbeam server yet. The protections above
              describe how the live service is designed to work, and each one
              switches on with the connection it belongs to. We will update
              this page as each piece goes live.
            </p>
          ),
        },
        {
          heading: "Report a security issue",
          body: (
            <p>
              Found something that looks wrong — a suspicious email claiming
              to be Postbeam, or a possible vulnerability? Please tell us
              through the <strong>Support</strong> page (category
              &quot;Account&quot;) so we can investigate quickly. Postbeam
              will never email you asking for your password or a sign-in
              code.
            </p>
          ),
        },
      ]}
    />
  );
}
