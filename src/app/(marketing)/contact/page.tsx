import type { Metadata } from "next";
import Link from "next/link";
import LegalPage from "@/components/LegalPage";

export const metadata: Metadata = {
  title: "Contact Postbeam",
  description:
    "Contact Postbeam support at postbeamhq@gmail.com, or sign in and open a tracked Support ticket. Refund policy and status links included.",
};

export default function ContactPage() {
  return (
    <LegalPage
      title="Contact Postbeam"
      intro={
        <>
          Need help with Postbeam, a charge, or connecting a platform? Email{" "}
          <a href="mailto:postbeamhq@gmail.com">postbeamhq@gmail.com</a> — or,
          if you already have an account, sign in and open{" "}
          <Link href="/support">Support</Link> to create a tracked ticket.
        </>
      }
      summary={[
        "Support email: postbeamhq@gmail.com.",
        "Signed-in members can also open Support in the app for a tracked ticket with replies.",
        "Billing and refund questions: see the Refund policy, then email us with the charge date and amount.",
        "Platform availability (TikTok audit, Meta review, X/LinkedIn coming soon) is listed on the status page.",
      ]}
      sections={[
        {
          heading: "Email support",
          body: (
            <p>
              Write to{" "}
              <a href="mailto:postbeamhq@gmail.com">
                <strong>postbeamhq@gmail.com</strong>
              </a>
              . Tell us the email on your Postbeam account, what you were
              trying to do, and the exact error message if you saw one.
              Screenshots help — but never send passwords, verification codes,
              API keys, or your full card number.
            </p>
          ),
        },
        {
          heading: "Support tickets in the app",
          body: (
            <p>
              Signed-in members can open <Link href="/support">Support</Link>,
              pick a category, and describe the issue. You get a ticket
              number (like PB-4832), and replies appear under My tickets on
              the Support page. The Support page needs sign-in first, so your
              tickets stay private to your account.
            </p>
          ),
        },
        {
          heading: "Billing, cancellation and refunds",
          body: (
            <p>
              Plans are Free, Starter $8/month ($1 first month for new
              monthly members), Creator $21/month and Pro $50/month, with
              yearly billing 40% off. You can cancel anytime from{" "}
              <Link href="/billing">Billing</Link> and keep your plan until
              the paid period ends. For duplicate charges, charges after
              cancellation, or other billing errors, read the{" "}
              <Link href="/refunds">refund policy</Link> and contact us with
              the charge date and amount.
            </p>
          ),
        },
        {
          heading: "What is live right now",
          body: (
            <p>
              YouTube posting is live with Google-approved access. TikTok
              direct posts stay private until TikTok&apos;s Content Posting
              audit passes. Instagram and Facebook work for tester-connected
              accounts while Meta verification and App Review complete;
              Facebook Pages post automatically and profiles use manual
              share. X and LinkedIn are coming soon. See the{" "}
              <Link href="/status">status page</Link> for the current state
              of each platform.
            </p>
          ),
        },
      ]}
    />
  );
}
