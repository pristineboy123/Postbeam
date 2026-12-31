import type { Metadata } from "next";
import Link from "next/link";
import LegalPage from "@/components/LegalPage";

export const metadata: Metadata = {
  title: "Refund policy",
  description:
    "Postbeam refund policy: cancel anytime, keep your plan until the paid period ends, billing errors refunded, other requests reviewed case by case.",
};

export default function RefundsPage() {
  return (
    <LegalPage
      title="Refund policy"
      intro={
        <>
          This policy explains how cancellations and refunds work for Postbeam
          paid plans (Starter, Creator and Pro). Questions about a charge?
          Email{" "}
          <a href="mailto:postbeamhq@gmail.com">postbeamhq@gmail.com</a> or
          sign in and open <Link href="/support">Support</Link>.
        </>
      }
      summary={[
        "Cancel anytime from Billing — no lock-in. You keep your paid plan until the end of the period you already paid for, then move to Free.",
        "Cancelling does not refund the current paid period, including the $1 first month on Starter monthly.",
        "Duplicate charges, charges after cancellation, and other genuine billing errors are refunded.",
        "Other refund requests are reviewed case by case — contact Support or postbeamhq@gmail.com.",
      ]}
      sections={[
        {
          heading: "Cancelling your plan",
          body: (
            <p>
              You can <strong>cancel anytime</strong> from the{" "}
              <Link href="/billing">billing page</Link>. Cancelling stops the
              next renewal. Your paid features keep working until the end of
              the month or year you already paid for, and your account then
              continues on the Free plan. Your drafts, calendar and
              already-published videos are not deleted by cancelling.
            </p>
          ),
        },
        {
          heading: "Current paid period",
          body: (
            <p>
              We do not refund the current paid period when you cancel,
              because you keep the plan until that period ends. This includes
              the discounted <strong>$1 first month</strong> for new Starter
              monthly members and yearly plans paid in advance. Cancelling
              early in a period does not create a partial refund, except
              where consumer law where you live gives you a refund right.
            </p>
          ),
        },
        {
          heading: "Billing errors we refund",
          body: (
            <>
              <p>Contact us and we will refund genuine billing errors, including:</p>
              <ul>
                <li>a duplicate charge for the same plan and period;</li>
                <li>a charge taken after you cancelled;</li>
                <li>a charge for a plan that was never activated on your account;</li>
                <li>an incorrect amount charged by our checkout.</li>
              </ul>
              <p>
                Approved refunds go back through Flutterwave, our payment provider,
                to the original payment method where possible. Bank processing
                times are outside our control.
              </p>
            </>
          ),
        },
        {
          heading: "Other refund requests",
          body: (
            <p>
              If Postbeam did not work as described — for example a paid
              feature was unavailable for a material part of your paid period
              because of a Postbeam fault — tell us what happened. Other
              refund requests are <strong>reviewed case by case</strong>; we
              may offer a refund, account credit, or a plan extension
              depending on the circumstances. Platform-side limits that we
              disclose in the app and on the{" "}
              <Link href="/status">status page</Link> (such as TikTok private
              posts during its audit, or Meta tester limits during App
              Review) do not by themselves guarantee a refund.
            </p>
          ),
        },
        {
          heading: "How to request a refund",
          body: (
            <p>
              Email{" "}
              <a href="mailto:postbeamhq@gmail.com">postbeamhq@gmail.com</a>{" "}
              or sign in and open <Link href="/support">Support</Link> and
              create a ticket. Include the email on your Postbeam account, the
              plan, the charge date and amount, and what went wrong. Never
              send your full card number. We will reply with the decision and,
              if approved, confirm when the refund has been sent to Flutterwave for
              processing.
            </p>
          ),
        },
        {
          heading: "X credits",
          body: (
            <p>
              Unused purchased X credits are not normally refundable, because
              they remain on your account for future X posts. If X credits
              were charged in error, or a post failed after credits were
              deducted, contact Support and we will restore the credits or
              refund the erroneous charge.
            </p>
          ),
        },
      ]}
    />
  );
}
