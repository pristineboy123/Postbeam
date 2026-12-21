"use client";

/**
 * support/page.tsx — the Support area, at "/support".
 *
 * Three ways to get help, top to bottom:
 *   1. Search the FAQ (instant answers, no waiting).
 *   2. Quick links to the pages people usually need.
 *   3. Contact support form → creates a ticket with a
 *      number like PB-4832, listed under "My tickets".
 *
 * Plus Beam, the chat assistant (bottom-right on every
 * page), for quick questions.
 *
 * HONEST LIMIT: tickets are saved in this browser for now
 * (src/lib/support.ts). Connecting a real support inbox
 * (email/helpdesk) is the next step — the form and ticket
 * list stay exactly the same when that happens.
 */

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { PageHeader } from "@/components/ui";
import { AccountsIcon, BillingIcon, ProfileIcon } from "@/components/icons";
import {
  closeTicket,
  createTicket,
  loadTickets,
  TICKET_CATEGORIES,
  TICKETS_CHANGED_EVENT,
  type SupportTicket,
  type TicketCategory,
} from "@/lib/support";
import { useProfile } from "@/lib/useProfile";
import { useToasts } from "@/components/Toasts";

/** FAQ articles. Answers must match what Postbeam does TODAY. */
const FAQS: { question: string; answer: string }[] = [
  {
    question: "How does scheduling work in Postbeam?",
    answer:
      "Go to Create post, upload your video, write a title and caption, tick the platforms, then choose Post now, Schedule (pick a date + time), or Save as draft. Scheduled posts appear on your Calendar, and everything is listed on the Posts page. YouTube can connect and test-upload from Accounts now; automatic scheduled publishing and the other platforms switch on as their developer approvals and cloud storage land, so queued posts are saved in Postbeam as a preview for now.",
  },
  {
    question: "Which platforms does each plan include, and what do they cost?",
    answer:
      "Free is $0/month and includes YouTube only (10 scheduled posts/month). Paid plans come in monthly or yearly billing — yearly saves 40% (you pay 60% of monthly x 12, billed once a year). Basic is $8/month — first-timers pay $1 for the first month on monthly billing — or $57.60/year ($4.80/month), and includes YouTube + TikTok (100 posts/month). Creator is $21/month or $151.20/year ($12.60/month) and includes all 4 video platforms — YouTube, TikTok, Instagram and Facebook — with unlimited posts. Professional is $50/month or $360/year ($30/month) with the 4 video platforms plus pro features like team seats and advanced analytics; X and LinkedIn are coming soon and will be included in Professional at launch. See the Billing & plans page for the full comparison.",
  },
  {
    question: "Why does my platform say \"Not connected\"?",
    answer:
      "YouTube connects now: go to Accounts, click Connect YouTube, choose the Google account that owns your channel, and approve access. If it says the Google keys are not added yet, the owner must put YOUTUBE_CLIENT_ID and YOUTUBE_CLIENT_SECRET in .env.local and restart Postbeam. TikTok, Instagram and Facebook still require developer-app approval, so they honestly show \"Not connected\". X and LinkedIn are coming soon and will be included in Professional at launch.",
  },
  {
    question: "How do I sign in? I forgot my password.",
    answer:
      "Postbeam has no passwords at all — sign in with your Google account (Continue with Google on the landing page), so there is no password to forget or change. Apple sign-in is coming soon. Sign out any time from the sidebar or Profile page.",
  },
  {
    question: "How do I change my profile picture or name?",
    answer:
      "Click your picture or name at the bottom of the sidebar to open your Profile. Every new member starts with the red Postbeam P as their picture; upload your own there, or remove it to go back to the P. You can also change your name, username, email, bio and timezone — changes save in your browser and update the sidebar immediately.",
  },
  {
    question: "How do I switch between dark mode and light mode?",
    answer:
      "Use the sun/moon toggle — top-right of the landing page, or next to your profile at the bottom of the sidebar. Postbeam remembers your choice in your browser. Dark mode is the brand default, matching the logo.",
  },
  {
    question: "Can I cancel my plan? What is the refund policy?",
    answer:
      "You can cancel anytime — there is no lock-in. Right now payments are not connected yet (Stripe is the next step), so no card has been charged and there is nothing to refund; the checkout on the Billing page is a labelled preview. Once payments are live, cancelling will stop the next renewal and you will keep your plan until the end of the paid period (month or year). Cancelling first asks your reason (a short survey). If you are on Basic monthly and have already paid both the $1 first month and the $8 second month, you may then be offered 40% off your next month ($8 → $4.80, then back to $8/month) to stay — accepting is optional. If the second month was not paid, or you are on Creator/Professional, no discount offer appears. If you were ever charged by mistake, open a support ticket below and we will put it right.",
  },
  {
    question: "My video didn't post. What went wrong?",
    answer:
      "First, check whether the platform is connected on Accounts. YouTube, Facebook + Instagram (one Meta login) and TikTok can connect on Accounts now; automatic publishing still waits on Meta App Review / TikTok audit, so queued posts are saved in Postbeam until publishing switches on. Second, check your plan includes that platform (Free = YouTube only; Basic adds TikTok; Creator = 4 video platforms; Professional = 4 video platforms + pro features; X + LinkedIn coming soon). Third, check the Posts and Calendar pages for status and scheduled time, and make sure your timezone is right on Profile. For YouTube, Google may keep API uploads private until Postbeam passes its audit. Still stuck? Open a ticket below with the post title and what happened.",
  },
  {
    question: "Are there limits on TikTok, Instagram, X or LinkedIn posting?",
    answer:
      "Yes, and they come from the platforms, not Postbeam. TikTok requires a developer app audit before posts can go public automatically; unaudited apps can only post privately. Instagram connects through Meta app review, needs a professional account, and some Instagram accounts cannot schedule through the API at all — only post immediately. For those accounts, Postbeam will hold your video and publish it at the scheduled time itself. X and LinkedIn are coming soon: X charges per post through its API (more for posts with links), so we paused it while we work out costs to keep pricing fair; LinkedIn needs developer app approval. Both will be included in the Professional plan at launch.",
  },
  {
    question: "How does the referral reward work?",
    answer:
      "Share your referral link from the Billing page. When a friend signs up through it and subscribes to the Creator or Professional plan, you earn 1 month free — the plan one tier below theirs: Creator plan earns you a Basic plan free; Professional plan earns you a Creator plan free. Inviting a Basic subscriber earns no reward. You earn the free month once per friend, on their first subscription. Renewals don't earn another reward — invite more creators to earn more. One free month at a time: even if 10 friends subscribe in the same month, you earn one reward month. After it ends, a new friend's first subscription can earn you another. Extra invites during an active reward month don't bank or stack extra months. Already on a higher plan? The reward month extends your current plan instead of downgrading you. Honest note: referral tracking and rewards activate when real accounts + payments connect, and the reward will apply as a free month/coupon — the referral count is a preview (0) until then.",
  },
  {
    question: "How do I reach a human for help?",
    answer:
      "Use the contact form on this page: pick a category, describe the issue, and you will get a ticket number (like PB-4832) listed under \"My tickets\" so it can be tracked. You can also chat with Beam, the assistant at the bottom-right of every page, for instant answers. Honest note: connecting the real support inbox (email/helpdesk) is the next step, so tickets are saved in your browser as a preview for now.",
  },
];

const QUICK_LINKS = [
  {
    href: "/billing",
    title: "Billing & plans",
    body: "Free, Basic ($8/mo; $1 first month), Creator ($21/mo) and Professional ($50/mo) — yearly saves 40%. Compare and upgrade.",
    Icon: BillingIcon,
  },
  {
    href: "/accounts",
    title: "Connect accounts",
    body: "Connect YouTube with Google OAuth, check TikTok/Instagram/Facebook status, and see X/LinkedIn coming soon.",
    Icon: AccountsIcon,
  },
  {
    href: "/profile",
    title: "Profile settings",
    body: "Picture, name, email, timezone, notifications and posting preferences.",
    Icon: ProfileIcon,
  },
];

const inputClass =
  "w-full rounded-xl border border-zinc-900/10 dark:border-white/10 bg-zinc-900/[0.03] dark:bg-white/[0.05] px-3.5 py-2.5 text-sm text-zinc-900 dark:text-white outline-none placeholder:text-zinc-400 focus:border-red-500";

export default function SupportPage() {
  const profile = useProfile();
  const { toast } = useToasts();
  const [query, setQuery] = useState("");
  const [openFaq, setOpenFaq] = useState<number | null>(0);
  const [tickets, setTickets] = useState<SupportTicket[]>([]);
  const [expandedTicket, setExpandedTicket] = useState<string | null>(null);

  // Form state
  const [category, setCategory] = useState<TicketCategory>("Posting issue");
  const [subject, setSubject] = useState("");
  const [message, setMessage] = useState("");
  const [email, setEmail] = useState("");
  const [emailTouched, setEmailTouched] = useState(false);
  const [error, setError] = useState("");
  const [justCreated, setJustCreated] = useState<SupportTicket | null>(null);

  // Load tickets, and reload if they change in another tab.
  useEffect(() => {
    const refresh = () => setTickets(loadTickets());
    refresh();
    window.addEventListener(TICKETS_CHANGED_EVENT, refresh);
    window.addEventListener("storage", refresh);
    return () => {
      window.removeEventListener(TICKETS_CHANGED_EVENT, refresh);
      window.removeEventListener("storage", refresh);
    };
  }, []);

  // Prefill the email from the profile, until the member edits it.
  const emailValue = emailTouched ? email : email || profile.email;

  // FAQ search: match the question or the answer.
  const visibleFaqs = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return FAQS;
    return FAQS.filter(
      (f) =>
        f.question.toLowerCase().includes(q) ||
        f.answer.toLowerCase().includes(q),
    );
  }, [query]);

  function submitTicket(e: React.FormEvent) {
    e.preventDefault();
    if (!subject.trim()) return setError("Please add a subject.");
    if (!message.trim()) return setError("Please describe the issue.");
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailValue.trim())) {
      return setError("Please add a valid email so support can reply.");
    }
    setError("");
    const ticket = createTicket({
      category,
      subject,
      message,
      email: emailValue,
    });
    setJustCreated(ticket);
    toast(`Ticket ${ticket.id} created (preview — saved in this browser)`);
    setSubject("");
    setMessage("");
    setExpandedTicket(ticket.id);
  }

  return (
    <div>
      <PageHeader
        title="How can we help?"
        subtitle="Search the answers below, chat with Beam (bottom-right), or open a support ticket and someone will help you resolve the issue."
      />

      {/* FAQ search */}
      <div className="mb-6">
        <label htmlFor="faq-search" className="sr-only">
          Search help articles
        </label>
        <input
          id="faq-search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="🔎 Search help… try “pricing”, “TikTok”, “password”"
          className={`${inputClass} py-3 text-base`}
        />
      </div>

      {/* FAQ accordion */}
      <section aria-label="Frequently asked questions" className="space-y-3">
        {visibleFaqs.length === 0 && (
          <p className="rounded-2xl border border-dashed border-zinc-900/15 dark:border-white/15 p-6 text-center text-sm text-zinc-600 dark:text-zinc-400">
            No answers match “{query}”. Try different words — or open a
            ticket below and a human will help.
          </p>
        )}
        {visibleFaqs.map((faq) => {
          const index = FAQS.indexOf(faq);
          const open = openFaq === index;
          return (
            <div
              key={faq.question}
              className="overflow-hidden rounded-2xl border border-zinc-900/10 dark:border-white/10 bg-zinc-900/[0.03] dark:bg-white/[0.03]"
            >
              <button
                type="button"
                onClick={() => setOpenFaq(open ? null : index)}
                aria-expanded={open}
                className="flex w-full items-center justify-between gap-3 px-5 py-4 text-left font-medium text-zinc-900 dark:text-white transition hover:bg-zinc-900/[0.03] dark:hover:bg-white/[0.04]"
              >
                {faq.question}
                <span aria-hidden className="shrink-0 text-red-600 dark:text-red-400">
                  {open ? "−" : "+"}
                </span>
              </button>
              {open && (
                <p className="px-5 pb-5 text-sm leading-relaxed text-zinc-600 dark:text-zinc-400">
                  {faq.answer}
                </p>
              )}
            </div>
          );
        })}
      </section>

      {/* Quick links */}
      <section aria-label="Quick links" className="mt-8 grid gap-4 sm:grid-cols-3">
        {QUICK_LINKS.map((link) => (
          <Link
            key={link.href}
            href={link.href}
            className="rounded-2xl border border-zinc-900/10 dark:border-white/10 bg-zinc-900/[0.03] dark:bg-white/[0.03] p-5 transition hover:border-red-600/40 hover:bg-red-600/[0.04]"
          >
            <p aria-hidden className="text-xl text-red-600 dark:text-red-400">
              <link.Icon className="h-5 w-5 shrink-0" />
            </p>
            <h2 className="mt-2 font-semibold text-zinc-900 dark:text-white">
              {link.title} →
            </h2>
            <p className="mt-1 text-sm leading-relaxed text-zinc-600 dark:text-zinc-400">
              {link.body}
            </p>
          </Link>
        ))}
      </section>

      {/* Contact support form */}
      <section className="mt-8 rounded-2xl border border-zinc-900/10 dark:border-white/10 bg-zinc-900/[0.03] dark:bg-white/[0.03] p-5 sm:p-6">
        <h2 className="text-lg font-semibold text-zinc-900 dark:text-white">
          Still need help? Contact support
        </h2>
        <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-400">
          Tell us what happened and you&apos;ll get a ticket number to track
          it. Honest note: the support inbox connection (email/helpdesk) is
          the next step, so tickets are saved in this browser as a preview
          for now.
        </p>

        {justCreated && (
          <div
            role="status"
            className="mt-4 rounded-2xl border border-emerald-400/30 bg-emerald-400/10 p-4 text-sm text-emerald-800 dark:text-emerald-200"
          >
            ✅ Ticket <strong>{justCreated.id}</strong> created — “
            {justCreated.subject}”. It&apos;s listed under My tickets below
            with status <strong>Open</strong>. (Preview: saved in this
            browser until the support inbox is connected.)
          </div>
        )}

        <form onSubmit={submitTicket} className="mt-5 grid gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="ticket-category" className="mb-1.5 block text-sm font-medium text-zinc-800 dark:text-zinc-200">
              Category
            </label>
            <select
              id="ticket-category"
              value={category}
              onChange={(e) => setCategory(e.target.value as TicketCategory)}
              className={inputClass}
            >
              {TICKET_CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="ticket-email" className="mb-1.5 block text-sm font-medium text-zinc-800 dark:text-zinc-200">
              Your email
            </label>
            <input
              id="ticket-email"
              type="email"
              value={emailValue}
              onChange={(e) => {
                setEmail(e.target.value);
                setEmailTouched(true);
              }}
              placeholder="you@example.com"
              className={inputClass}
            />
          </div>
          <div className="sm:col-span-2">
            <label htmlFor="ticket-subject" className="mb-1.5 block text-sm font-medium text-zinc-800 dark:text-zinc-200">
              Subject
            </label>
            <input
              id="ticket-subject"
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              placeholder="e.g. My TikTok post didn't go out"
              className={inputClass}
            />
          </div>
          <div className="sm:col-span-2">
            <label htmlFor="ticket-message" className="mb-1.5 block text-sm font-medium text-zinc-800 dark:text-zinc-200">
              What happened?
            </label>
            <textarea
              id="ticket-message"
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              rows={5}
              placeholder="Describe the issue: what you did, what you expected, and what happened instead. Post titles and times help a lot."
              className={inputClass}
            />
          </div>
          {error && (
            <p role="alert" className="text-sm font-medium text-red-600 dark:text-red-400 sm:col-span-2">
              {error}
            </p>
          )}
          <div className="sm:col-span-2">
            <button
              type="submit"
              className="rounded-xl bg-red-600 px-6 py-2.5 text-sm font-semibold text-white transition hover:bg-red-500"
            >
              Send to support
            </button>
          </div>
        </form>
      </section>

      {/* My tickets */}
      <section aria-label="My tickets" className="mt-8">
        <h2 className="text-lg font-semibold text-zinc-900 dark:text-white">
          My tickets
        </h2>
        {tickets.length === 0 ? (
          <p className="mt-3 rounded-2xl border border-dashed border-zinc-900/15 dark:border-white/15 p-6 text-center text-sm text-zinc-600 dark:text-zinc-400">
            No tickets yet. If you hit an issue, open one above and it will
            appear here with its number and status.
          </p>
        ) : (
          <div className="mt-3 space-y-3">
            {tickets.map((ticket) => {
              const expanded = expandedTicket === ticket.id;
              return (
                <article
                  key={ticket.id}
                  className="rounded-2xl border border-zinc-900/10 dark:border-white/10 bg-zinc-900/[0.03] dark:bg-white/[0.03] p-5"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0">
                      <h3 className="font-medium text-zinc-900 dark:text-white">
                        {ticket.subject}
                      </h3>
                      <p className="mt-0.5 text-xs text-zinc-500">
                        {ticket.id} · {ticket.category} ·{" "}
                        {new Date(ticket.createdAt).toLocaleString()} ·{" "}
                        {ticket.email}
                      </p>
                    </div>
                    <span
                      className={`inline-flex rounded-full border px-2.5 py-1 text-xs font-medium ${
                        ticket.status === "Open"
                          ? "border-amber-400/20 bg-amber-400/10 text-amber-700 dark:text-amber-300"
                          : ticket.status === "Answered"
                            ? "border-sky-400/20 bg-sky-400/10 text-sky-700 dark:text-sky-300"
                            : "border-emerald-400/20 bg-emerald-400/10 text-emerald-700 dark:text-emerald-300"
                      }`}
                    >
                      {ticket.status}
                    </span>
                  </div>

                  {expanded && (
                    <div className="mt-3 space-y-3">
                      <p className="whitespace-pre-line rounded-xl bg-zinc-900/[0.03] dark:bg-white/[0.04] p-4 text-sm leading-relaxed text-zinc-700 dark:text-zinc-300">
                        {ticket.message}
                      </p>
                      {(ticket.replies ?? []).map((reply, i) => (
                        <div
                          key={i}
                          className="rounded-xl border border-red-500/25 bg-red-500/[0.06] p-4"
                        >
                          <p className="text-xs font-semibold text-red-700 dark:text-red-300">
                            Postbeam Support ·{" "}
                            {new Date(reply.at).toLocaleString()}
                          </p>
                          <p className="mt-1 whitespace-pre-line text-sm leading-relaxed text-zinc-800 dark:text-zinc-200">
                            {reply.body}
                          </p>
                        </div>
                      ))}
                    </div>
                  )}

                  <div className="mt-4 flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        setExpandedTicket(expanded ? null : ticket.id)
                      }
                      aria-expanded={expanded}
                      className="rounded-lg border border-zinc-900/10 dark:border-white/10 px-3 py-1.5 text-xs font-medium text-zinc-700 dark:text-zinc-300 transition hover:bg-zinc-900/5 dark:hover:bg-white/5"
                    >
                      {expanded ? "Hide message" : "View message"}
                    </button>
                    {ticket.status !== "Closed" && (
                      <button
                        type="button"
                        onClick={() => closeTicket(ticket.id)}
                        className="rounded-lg border border-emerald-500/30 px-3 py-1.5 text-xs font-medium text-emerald-700 dark:text-emerald-300 transition hover:bg-emerald-400/10"
                      >
                        ✓ Mark resolved / close ticket
                      </button>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
