"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { PageHeader } from "@/components/ui";
import { AccountsIcon, BillingIcon, ProfileIcon } from "@/components/icons";
import {
  clearLocalTickets,
  fetchSupportTickets,
  loadTickets,
  normalizeDbTicket,
  postSupportTicketAction,
  TICKET_CATEGORIES,
  type SupportTicket,
  type TicketCategory,
} from "@/lib/support";
import { useSession, GOOGLE_SIGN_IN_URL } from "@/lib/useSession";
import { SUPPORT_POLL_MS } from "@/lib/polling";
import { useProfile } from "@/lib/useProfile";
import { useToasts } from "@/components/Toasts";

const FAQS: { question: string; answer: string }[] = [
  {
    question: "Can CutX or another editor publish to my Postbeam?",
    answer: "Yes. When you tap Publish in CutX, it sends you to Postbeam to approve the connection once. After that, CutX can transfer your finished video, title, caption and hashtags to Postbeam as a draft, then post instantly or schedule it to platforms you connected, under your normal plan limits. CutX never sees your password, and you can revoke it anytime in Profile → Connected apps. Developers: see postbeamhq.com/developers.",
  },
  {
    question: "Does Postbeam delete my video from storage after posting?",
    answer: "Postbeam deletes its stored copy automatically. Post now: the staging copy is deleted right after posting. Scheduled/Bulk: the large video is deleted as soon as the post finishes — your post record stays with title, caption, date, platforms, status, platform links and the small cover thumbnail — posted, or finally failed after all retries. They are kept only while the post is scheduled, publishing or retrying, or while a Facebook manual-share package is waiting (kept until you mark it shared, dismiss it, or 30 days pass). Abandoned uploads are swept automatically after 24 hours. Deleting Postbeam's copy never deletes the video already published on YouTube/TikTok/Instagram/Facebook.",
  },
  {
    question: "How does scheduling work in Postbeam?",
    answer:
      "Go to Create post, upload your video, write a title and caption, tick the platforms, then choose Post now, Schedule (pick a date + time), or Save as draft. Scheduled posts appear on your Calendar, and everything is listed on the Posts page. Scheduled posts are stored on Postbeam's server and publish automatically at the set time — you do not need to keep Postbeam open. Platform limits still apply: Instagram publishing waits on Meta App Review, and TikTok direct posts stay private until TikTok's Content Posting audit passes.",
  },
  {
    question: "Do I need to reconnect YouTube every day or every time I post?",
    answer:
      "No. You connect YouTube once on the Accounts page and it stays connected — post today, come back tomorrow or next week, and post again without reconnecting. Behind the scenes Google's access key expires about every hour, but Postbeam renews it automatically; you never see that. You would only need to reconnect if you disconnect YouTube yourself, remove Postbeam's access in your Google settings, or Google cancels the key for security reasons (for example after a password change).",
  },
  {
    question: "If I'm away or inactive for two weeks, will my scheduled videos still post?",
    answer:
      "Yes — that is the point of scheduling. Your connection stays saved while you are inactive, your scheduled videos are stored on Postbeam's server (not your phone or browser), and Postbeam publishes each one at its scheduled time even if you never open the app. The exceptions: if you disconnect the platform or remove Postbeam's access in the platform's settings, if the platform cancels the connection for security reasons, or if your channel hits the platform's daily upload limit.",
  },
  {
    question: "What happens when I disconnect YouTube?",
    answer:
      "Postbeam immediately deletes the authorization token (the digital key Google gave Postbeam when you connected — it is not your password) and the stored connection, so Postbeam can no longer publish to or read analytics from that channel. Videos already published on YouTube stay on your channel, and your drafts and scheduled posts stay in your Postbeam account — they just cannot publish to YouTube until you reconnect.",
  },
  {
    question: "What is an authorization token, and why is it deleted within 7 days?",
    answer:
      "When you connect a platform, it gives Postbeam an authorization token — a digital key that lets Postbeam publish and read analytics for you without ever seeing your password. If you disconnect the platform or ask us to delete your data, YouTube's rules require stored YouTube data and tokens to be deleted within 7 days at the latest. Postbeam deletes the token and stored connection immediately when you disconnect in the app; the 7 days in our Privacy Policy is the maximum deadline, not a waiting period.",
  },
  {
    question: "Which platforms does each plan include, and what do they cost?",
    answer:
      "Free is $0/month and includes YouTube only (10 scheduled posts/month). Paid plans come in monthly or yearly billing — yearly saves 40% (you pay 60% of monthly x 12, billed once a year). Starter is $8/month — first-timers pay $1 for the first month on monthly billing — or $57.60/year ($4.80/month), and includes YouTube + TikTok (100 posts/month). Creator is $21/month or $151.20/year ($12.60/month) and includes all 4 video platforms — YouTube, TikTok, Instagram and Facebook — with unlimited posts. Pro is $50/month or $360/year ($30/month) with the 4 video platforms plus pro features like team seats and advanced analytics; X and Snapchat are coming soon and will be included in Pro at launch. See the Billing & plans page for the full comparison.",
  },
  {
    question: "Why does my platform say \"Not connected\"?",
    answer:
      "YouTube connects now: go to Accounts, click Connect YouTube, choose the Google account that owns your channel, and approve access. If it says the Google keys are not added yet, the owner must put YOUTUBE_CLIENT_ID and YOUTUBE_CLIENT_SECRET in .env.local and restart Postbeam. TikTok, Instagram and Facebook still require developer-app approval, so they honestly show \"Not connected\". X and Snapchat are coming soon and locked for now; both will be included in Pro at launch.",
  },
  {
    question: "Can Postbeam post to my Facebook profile without a Page?",
    answer:
      "Yes — with manual share. Meta removed the permission that let apps auto-post to personal Facebook profiles in 2018, so no scheduler can post to your profile automatically. If your connected Facebook account has a Page, Postbeam posts to the Page automatically. If it has no Page, Postbeam prepares the video and caption with Share, Download, Copy caption and Open Facebook buttons; you post it yourself, then tap Mark shared. It is never shown as Posted before that. Scheduled profile posts become 'Ready to share' at their scheduled time (other platforms still publish automatically), and the video is kept for 30 days until you mark it shared or dismiss it. To switch to automatic, create a Page, reconnect Facebook in Accounts, and select the Page.",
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
      "You can cancel anytime — there is no lock-in. Cancelling stops the next renewal and you will keep your plan until the end of the paid period (month or year). Cancelling first asks your reason (a short survey), then offers you a chat with Postbeam support: tell us what price you are comfortable with and we will see what we can do to keep you. Your plan stays active while you chat — nothing is cancelled unless you choose to continue cancelling, which you can always do. Cancelling does not refund the current paid period. Duplicate charges, charges after cancellation and other genuine billing errors are refunded; other requests are reviewed case by case. See the Refund policy page linked in the footer, then open a ticket below or email postbeamhq@gmail.com with the charge date and amount.",
  },
  {
    question: "My video didn't post. What went wrong?",
    answer:
      "First, check whether the platform is connected on Accounts. YouTube, Facebook + Instagram (one Meta login) and TikTok can connect on Accounts now; automatic publishing still waits on Meta App Review / TikTok audit, so queued posts are saved in Postbeam until publishing switches on. Second, check your plan includes that platform (Free = YouTube only; Starter adds TikTok; Creator = 4 video platforms; Pro = 4 video platforms + pro features; X and Snapchat coming soon). Third, check the Posts and Calendar pages for status and scheduled time, and make sure your timezone is right on Profile. For YouTube, Google may keep API uploads private until Postbeam passes its audit. Still stuck? Open a ticket below with the post title and what happened.",
  },
  {
    question: "Are there limits on TikTok, Instagram, X or Snapchat posting?",
    answer:
      "Yes, and they come from the platforms, not Postbeam. TikTok has approved Postbeam; if TikTok still treats your connection as a test connection, disconnect and reconnect TikTok in Accounts. Instagram connects through Meta app review, needs a professional account, and some Instagram accounts cannot schedule through the API at all — only post immediately. For those accounts, Postbeam will hold your video and publish it at the scheduled time itself. X is coming soon: X charges per post through its API (more for posts with links), so we paused it while we work out costs to keep pricing fair; it will be included in Pro at launch. Snapchat is coming soon and locked for now; it will be included in Pro at launch.",
  },
  {
    question: "How does the referral reward work?",
    answer:
      "Share your referral link from the Referrals page. When a friend signs up through it and subscribes to the Creator or Pro plan, you earn 1 month free — the plan one tier below theirs: Creator plan earns you a Starter plan free; Pro plan earns you a Creator plan free. Inviting a Starter subscriber earns no reward. You earn the free month once per friend, on their first subscription. Renewals don't earn another reward — invite more creators to earn more. One free month at a time: even if 10 friends subscribe in the same month, you earn one reward month. After it ends, a new friend's first subscription can earn you another. Extra invites during an active reward month don't bank or stack extra months. Already on a higher plan? The reward month extends your current plan instead of downgrading you. Track invites and earnings on the Referrals page.",
  },
  {
    question: "How do I reach a human for help?",
    answer:
      "Use the contact form on this page: pick a category, describe the issue, and you will get a ticket number (like PB-4832) listed under \"My tickets\" so it can be tracked. You can also email postbeamhq@gmail.com, or chat with Beam, the assistant at the bottom-right of every page, for instant answers. Tickets go straight to Postbeam Support and replies appear here under My tickets.",
  },
];

const QUICK_LINKS = [
  {
    href: "/billing",
    title: "Billing & plans",
    body: "Free, Starter ($8/mo; $1 first month), Creator ($21/mo) and Pro ($50/mo) — yearly saves 40%. Compare and upgrade.",
    Icon: BillingIcon,
  },
  {
    href: "/accounts",
    title: "Connect accounts",
    body: "Connect YouTube with Google OAuth, check TikTok/Instagram/Facebook status, and see X and Snapchat coming soon.",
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

  const [category, setCategory] = useState<TicketCategory>("Posting issue");
  const [subject, setSubject] = useState("");
  const [message, setMessage] = useState("");
  const [email, setEmail] = useState("");
  const [emailTouched, setEmailTouched] = useState(false);
  const [error, setError] = useState("");
  const [justCreated, setJustCreated] = useState<SupportTicket | null>(null);
  const [ticketsLoading, setTicketsLoading] = useState(true);
  const [ticketsError, setTicketsError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [replyDrafts, setReplyDrafts] = useState<Record<string, string>>({});
  const [replyBusy, setReplyBusy] = useState<string | null>(null);
  const [highlightTicket, setHighlightTicket] = useState<string | null>(null);
  const migratedRef = useRef(false);

  // Deep links: /support?ticket=<id> expands + highlights that ticket
  // (retention chat from Billing); ?category=&subject=&message=
  // prefills the form when ticket creation failed on the way here.
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const ticketId = params.get("ticket");
    if (ticketId) {
      setExpandedTicket(ticketId);
      setHighlightTicket(ticketId);
    }
    const prefillCategory = params.get("category");
    if (prefillCategory && TICKET_CATEGORIES.includes(prefillCategory as TicketCategory)) {
      setCategory(prefillCategory as TicketCategory);
    }
    const prefillSubject = params.get("subject");
    if (prefillSubject) setSubject(prefillSubject.slice(0, 200));
    const prefillMessage = params.get("message");
    if (prefillMessage) setMessage(prefillMessage.slice(0, 5000));
  }, []);

  useEffect(() => {
    if (!highlightTicket || ticketsLoading) return;
    document
      .getElementById(`ticket-${highlightTicket}`)
      ?.scrollIntoView({ behavior: "smooth", block: "center" });
  }, [highlightTicket, ticketsLoading, tickets]);
  const session = useSession();

  const refreshTickets = useCallback(async () => {
    try {
      if (!migratedRef.current) {
        const local = loadTickets();
        if (local.length > 0) {
          const res = await fetch("/api/support/tickets", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ legacyTickets: local }),
          });
          if (res.ok) clearLocalTickets();
        }
        migratedRef.current = true;
      }
      const data = await fetchSupportTickets();
      setTickets(data.tickets);
      setTicketsError("");
    } catch (e) {
      setTicketsError(e instanceof Error ? e.message : "Could not load tickets.");
    } finally {
      setTicketsLoading(false);
    }
  }, []);

  useEffect(() => {
    if (session === null) return;
    if (!session.signedIn) { setTicketsLoading(false); return; }
    void refreshTickets();
    const onFocus = () => { void refreshTickets(); };
    const timer = window.setInterval(() => { if (document.visibilityState === "visible") onFocus(); }, SUPPORT_POLL_MS);
    window.addEventListener("focus", onFocus);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("focus", onFocus);
    };
  }, [session, refreshTickets]);

  const emailValue = session?.user?.email || (emailTouched ? email : email || profile.email);

  const visibleFaqs = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return FAQS;
    return FAQS.filter(
      (f) =>
        f.question.toLowerCase().includes(q) ||
        f.answer.toLowerCase().includes(q),
    );
  }, [query]);

  async function submitTicket(e: React.FormEvent) {
    e.preventDefault();
    if (!subject.trim()) return setError("Please add a subject.");
    if (!message.trim()) return setError("Please describe the issue.");
    setError("");
    setSubmitting(true);
    try {
      const res = await fetch("/api/support/tickets", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ category, subject, message }),
      });
      const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
      if (!res.ok) throw new Error(String(data.error ?? "Could not send ticket."));
      const ticket = normalizeDbTicket((data.ticket ?? {}) as Record<string, unknown>);
      setJustCreated(ticket);
      toast(`Ticket ${ticket.id} sent to Postbeam Support`);
      setSubject("");
      setMessage("");
      setExpandedTicket(ticket.id);
      await refreshTickets();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not send ticket.");
    } finally {
      setSubmitting(false);
    }
  }

  async function ticketAction(id: string, payload: Record<string, unknown>) {
    setReplyBusy(id);
    try {
      const updated = await postSupportTicketAction(id, payload);
      setTickets((prev) => prev.map((t) => (t.id === id ? updated : t)));
      if (payload.action === "reply" || !payload.action) {
        setReplyDrafts((prev) => ({ ...prev, [id]: "" }));
      }
    } catch (err) {
      toast(err instanceof Error ? err.message : "Support action failed.");
    } finally {
      setReplyBusy(null);
    }
  }

  return (
    <div>
      <PageHeader
        title="How can we help?"
        subtitle="Search the answers below, chat with Beam (bottom-right), or open a support ticket and someone will help you resolve the issue."
      />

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

      <section className="mt-8 rounded-2xl border border-zinc-900/10 dark:border-white/10 bg-zinc-900/[0.03] dark:bg-white/[0.03] p-5 sm:p-6">
        <h2 className="text-lg font-semibold text-zinc-900 dark:text-white">
          Still need help? Contact support
        </h2>
        <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-400">
          Tell us what happened and you&apos;ll get a ticket number to track
          it. Your ticket goes straight to Postbeam Support — replies appear
          under My tickets below.
        </p>

        {justCreated && (
          <div
            role="status"
            className="mt-4 rounded-2xl border border-emerald-400/30 bg-emerald-400/10 p-4 text-sm text-emerald-800 dark:text-emerald-200"
          >
            ✅ Ticket <strong>{justCreated.id}</strong> created — “
            {justCreated.subject}”. It&apos;s listed under My tickets below
            with status <strong>Open</strong>.
          </div>
        )}

        {session && !session.signedIn && (
          <p className="mt-4 rounded-xl border border-amber-400/30 bg-amber-400/10 p-4 text-sm text-amber-800 dark:text-amber-200">
            Sign in with Google first so support can reply to your account.{" "}
            <a href={GOOGLE_SIGN_IN_URL} className="font-semibold underline underline-offset-4">Sign in</a>
          </p>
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
              disabled={submitting || !session?.signedIn}
              className="rounded-xl bg-red-600 px-6 py-2.5 text-sm font-semibold text-white transition hover:bg-red-500 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {submitting ? "Sending…" : "Send to support"}
            </button>
          </div>
        </form>
      </section>

      <section aria-label="My tickets" className="mt-8">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-lg font-semibold text-zinc-900 dark:text-white">
            My tickets
            {tickets.some((t) => t.memberUnread) && (
              <span className="ml-2 rounded-full bg-red-600 px-2 py-0.5 text-xs font-semibold text-white">
                {tickets.filter((t) => t.memberUnread).length} new repl{tickets.filter((t) => t.memberUnread).length === 1 ? "y" : "ies"}
              </span>
            )}
          </h2>
          <button type="button" onClick={() => void refreshTickets()} className="rounded-lg border border-zinc-900/10 px-3 py-1.5 text-xs font-medium dark:border-white/10">
            ↻ Refresh
          </button>
        </div>
        {ticketsError && (
          <p role="alert" className="mt-3 rounded-xl border border-red-400/30 bg-red-400/10 p-4 text-sm text-red-700 dark:text-red-300">{ticketsError}</p>
        )}
        {ticketsLoading ? (
          <p className="mt-3 text-sm text-zinc-500">Loading your tickets…</p>
        ) : tickets.length === 0 ? (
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
                  id={`ticket-${ticket.id}`}
                  className={`rounded-2xl border bg-zinc-900/[0.03] dark:bg-white/[0.03] p-5 ${
                    highlightTicket === ticket.id
                      ? "border-red-500/60 ring-2 ring-red-500/30"
                      : "border-zinc-900/10 dark:border-white/10"
                  }`}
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
                      {(ticket.messages ?? []).map((msg) => (
                        <div
                          key={msg.id}
                          className={msg.sender === "support"
                            ? "rounded-xl border border-red-500/25 bg-red-500/[0.06] p-4"
                            : "rounded-xl bg-zinc-900/[0.03] dark:bg-white/[0.04] p-4"}
                        >
                          <p className={`text-xs font-semibold ${msg.sender === "support" ? "text-red-700 dark:text-red-300" : "text-zinc-500"}`}>
                            {msg.sender === "support" ? "Postbeam Support" : "You"} ·{" "}
                            {new Date(msg.createdAt).toLocaleString()}
                          </p>
                          <p className="mt-1 whitespace-pre-line text-sm leading-relaxed text-zinc-800 dark:text-zinc-200">
                            {msg.body}
                          </p>
                        </div>
                      ))}
                      <label className="block">
                        <span className="text-xs font-semibold uppercase tracking-wide text-zinc-500">Reply</span>
                        <textarea
                          value={replyDrafts[ticket.id] ?? ""}
                          onChange={(e) => setReplyDrafts((prev) => ({ ...prev, [ticket.id]: e.target.value }))}
                          rows={3}
                          placeholder="Continue the conversation…"
                          className={`${inputClass} mt-1.5`}
                        />
                      </label>
                      <button
                        type="button"
                        disabled={replyBusy === ticket.id || !(replyDrafts[ticket.id] ?? "").trim()}
                        onClick={() => void ticketAction(ticket.id, { action: "reply", body: replyDrafts[ticket.id] })}
                        className="rounded-xl bg-red-600 px-4 py-2 text-sm font-semibold text-white transition hover:bg-red-500 disabled:cursor-not-allowed disabled:opacity-50"
                      >
                        {replyBusy === ticket.id ? "Sending…" : "Send reply"}
                      </button>
                    </div>
                  )}

                  <div className="mt-4 flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setExpandedTicket(expanded ? null : ticket.id);
                        if (!expanded && ticket.memberUnread) void ticketAction(ticket.id, { action: "read" });
                      }}
                      aria-expanded={expanded}
                      className="rounded-lg border border-zinc-900/10 dark:border-white/10 px-3 py-1.5 text-xs font-medium text-zinc-700 dark:text-zinc-300 transition hover:bg-zinc-900/5 dark:hover:bg-white/5"
                    >
                      {expanded ? "Hide conversation" : ticket.memberUnread ? "View conversation • new reply" : "View conversation"}
                    </button>
                    {ticket.status !== "Closed" ? (
                      <button
                        type="button"
                        disabled={replyBusy === ticket.id}
                        onClick={() => void ticketAction(ticket.id, { action: "close" })}
                        className="rounded-lg border border-emerald-500/30 px-3 py-1.5 text-xs font-medium text-emerald-700 dark:text-emerald-300 transition hover:bg-emerald-400/10"
                      >
                        ✓ Mark resolved / close ticket
                      </button>
                    ) : (
                      <button
                        type="button"
                        disabled={replyBusy === ticket.id}
                        onClick={() => void ticketAction(ticket.id, { action: "reopen" })}
                        className="rounded-lg border border-zinc-900/10 px-3 py-1.5 text-xs font-medium text-zinc-700 transition hover:bg-zinc-900/5 dark:border-white/10 dark:text-zinc-300 dark:hover:bg-white/5"
                      >
                        Reopen ticket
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
