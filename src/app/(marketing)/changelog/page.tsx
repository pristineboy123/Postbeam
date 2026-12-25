
import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import MarketingFooter from "@/components/MarketingFooter";
import ThemeToggle from "@/components/ThemeToggle";

export const metadata: Metadata = {
  title: "What's new",
  description:
    "Postbeam changelog — new features, improvements and fixes, newest first.",
};

interface ChangelogEntry {
  date: string;
  title: string;
  tag: "New" | "Improved";
  points: string[];
}

const ENTRIES: ChangelogEntry[] = [
  {
    date: "25 December 2026",
    title: "Plan names: Starter and Pro",
    tag: "Improved",
    points: [
      "Our plans are now Free, Starter, Creator and Pro. Starter was Basic and Pro was Professional — same prices, same features, only the names changed.",
    ],
  },
  {
    date: "23 December 2026",
    title: "Payments through Bachs (test mode)",
    tag: "New",
    points: [
      "Paid plans now check out through Bachs secure checkout — Starter $1 first month then $8, Creator $21, Pro $50, yearly 40% off. While Bachs account verification completes, checkout runs in sandbox test mode and no real money moves.",
      "Your plan activates from Bachs payment confirmation, billing history shows real invoices, and cancelling keeps your plan until the end of the paid period.",
      "Card numbers never touch Postbeam's servers.",
    ],
  },
  {
    date: "22 December 2026",
    title: "Production cleanup — real data only",
    tag: "Improved",
    points: [
      "Removed every example post, sample metric, sample member and simulated payment history. Dashboards, Analytics and Admin now show your real data or honest empty states.",
      "Admin shows the owner only with $0 MRR until the member database and Stripe connect.",
      "Checkout stays disabled until Stripe is connected — no fake upgrades.",
    ],
  },
  {
    date: "20 December 2026",
    title: "Sign in with Google",
    tag: "New",
    points: [
      "Continue with Google on the landing page now really signs you in — pick your Google account and you land on your dashboard. No Postbeam password, ever.",
      "Your name, email and Google photo show in the sidebar and Profile, with Sign out in both places. Sessions last 30 days.",
      "Apple sign-in is coming soon.",
    ],
  },
  {
    date: "20 December 2026",
    title: "Uploads up to 2 GB",
    tag: "Improved",
    points: [
      "The per-video upload limit is now 2 GB on Create post, Bulk upload and the YouTube upload — up from the old 256 MB test limit.",
      "YouTube uploads now stream in 8 MB chunks through a resumable session, with real progress. If your connection drops, Postbeam asks YouTube where it stopped and resumes instead of starting the whole file over.",
      "Files over 2 GB are rejected with a clear message before anything uploads.",
    ],
  },
  {
    date: "20 December 2026",
    title: "Live YouTube stats on Analytics",
    tag: "New",
    points: [
      "Once YouTube is connected, Analytics shows your real channel at the top: subscribers, total views, video count, recent likes, comments and engagement.",
      "See your best recent video and a table of your latest 10 uploads with views, likes and comments, plus a Refresh button for fresh numbers.",
      "Analytics shows real channel data only — no sample numbers.",
    ],
  },
  {
    date: "20 December 2026",
    title: "Drag & drop video uploading",
    tag: "Improved",
    points: [
      "Drag a video straight onto Create post — the box lights up, and dropping onto an existing preview replaces it. Clicking to browse still works.",
      "Bulk upload accepts several dropped videos at once, and the YouTube upload on Accounts accepts drag & drop too.",
      "Non-video files are rejected with a clear message, and dropping a file outside the upload box no longer makes the browser open it and lose your form.",
    ],
  },
  {
    date: "20 December 2026",
    title: "YouTube connection & upload",
    tag: "New",
    points: [
      "Connect YouTube from Accounts with real Google OAuth — Postbeam never sees your Google password, and tokens stay server-side in an encrypted httpOnly cookie for the local preview.",
      "Connected channel title, handle, subscribers, videos and views appear on Accounts, and Beam's analytics adapter now reads real recent-video statistics through a server route.",
      "Upload one video directly to your channel with title, description, tags and privacy choice. Until Google audits Postbeam, YouTube may keep API uploads private.",
    ],
  },
  {
    date: "20 December 2026",
    title: "Installable app & trust pages",
    tag: "New",
    points: [
      "Postbeam is now installable: add it to your home screen like a real app, with an offline page when there's no connection.",
      "Cookie consent banner — essential storage only, no tracking cookies.",
      "This changelog, plus a Security page explaining sign-in, tokens and permissions.",
      "Data export now includes your plan, caption templates and support tickets, not just profile and posts.",
    ],
  },
  {
    date: "20 December 2026",
    title: "Referral rewards with fair rules",
    tag: "New",
    points: [
      "Invite a creator who subscribes to Creator and earn a Starter plan free for 1 month; a Pro friend earns you a Creator plan free for 1 month.",
      "Fair catches built in: once per friend on their first subscription only, renewals earn nothing, and one free reward month at a time — even if 10 friends join in the same month.",
      "Reward table and terms on Billing, in the Terms, Beam bot and Support FAQ.",
    ],
  },
  {
    date: "20 December 2026",
    title: "Starter retention offer & cancel survey",
    tag: "New",
    points: [
      "Cancelling now asks why first — 10 reasons to choose from, so we learn what to fix.",
      "Starter monthly members who paid $1 then $8 and try to cancel are offered 40% off the next month ($8 → $4.80) to stay. Creator and Pro cancel normally, no discount games.",
    ],
  },
  {
    date: "20 December 2026",
    title: "Upgrade pop-up for locked platforms",
    tag: "Improved",
    points: [
      "Clicking a platform your plan doesn't include now explains itself: which plan unlocks it, the price, and an Upgrade button — in calendar edit, Create post, bulk upload and profile defaults.",
      "X and LinkedIn show their matching “Coming soon — included in Pro at launch” pop-up.",
    ],
  },
  {
    date: "20 December 2026",
    title: "Calendar day panel",
    tag: "New",
    points: [
      "Click any calendar day to pop out that day's scheduled posts — edit title, caption, time and platforms, delete with confirmation, or add a new post to that day with the date prefilled.",
      "Drag-and-drop rescheduling and Beam's ★ recommended days kept.",
    ],
  },
  {
    date: "20 December 2026",
    title: "Silent landing videos & bigger poster boxes",
    tag: "Improved",
    points: [
      "The six platform boxes on the landing page now play short silent video loops — audio removed from the files completely, small platform icon as a badge.",
      "Bigger, taller video boxes in a 3 × 2 grid; Coming soon badges kept on X and LinkedIn.",
    ],
  },
  {
    date: "20 December 2026",
    title: "Link-in-bio & one Save button",
    tag: "New",
    points: [
      "Social handles & link-in-bio: one public page (/u/yourname) with buttons to all your channels, ready to paste into every bio.",
      "Profile now has one sticky “Save changes” button at the top, beside your current plan — edit anything, press once.",
    ],
  },
  {
    date: "20 December 2026",
    title: "Pro polish round",
    tag: "New",
    points: [
      "Privacy policy and Terms of service in plain English, Status page, landing FAQ and rich footer.",
      "Onboarding checklist, empty states, toast confirmations and keyboard shortcuts (C / D / P / ?).",
      "Bulk upload, drag-and-drop calendar, caption templates, first-comment field, team seats preview and weekly report preview.",
    ],
  },
  {
    date: "20 December 2026",
    title: "Postbeam is born",
    tag: "New",
    points: [
      "Landing page with “Beam your videos to every platform”, Google/Apple sign-in buttons (wiring next) and the red P as every new member's default picture.",
      "Dashboard, Create post with AI title & hashtag suggestions, best-time-to-post, Posts, Calendar, Analytics preview, Accounts, Billing & plans, Profile and Support with Beam, the chat assistant.",
      "Plans set: Free (YouTube), Starter $8 (YouTube + TikTok, first month $1), Creator $21 (4 video platforms), Pro $50 (pro features; X & LinkedIn included at launch). Yearly billing saves 40%.",
    ],
  },
];

export default function ChangelogPage() {
  return (
    <div className="relative min-h-screen overflow-hidden bg-zinc-50 dark:bg-black">
      <div aria-hidden className="landing-bg pointer-events-none absolute inset-0" />
      <div className="relative mx-auto w-full max-w-3xl px-5 pb-16 pt-8 sm:px-8">
        <div className="flex items-center justify-between">
          <Link href="/" className="inline-flex items-center gap-3">
            <Image
              src="/postbeam-logo.jpg"
              alt="Postbeam logo"
              width={40}
              height={40}
              className="h-10 w-10 rounded-xl object-cover ring-1 ring-zinc-900/10 dark:ring-white/15"
            />
            <span className="text-lg font-bold tracking-tight text-zinc-900 dark:text-white">
              Postbeam
            </span>
          </Link>
          <ThemeToggle />
        </div>

        <header className="mt-12">
          <h1 className="text-4xl font-extrabold tracking-tight text-zinc-900 dark:text-white sm:text-5xl">
            What&apos;s new
          </h1>
          <p className="mt-4 leading-relaxed text-zinc-600 dark:text-zinc-400">
            Every Postbeam update, newest first. Features still connecting are
            built and ready — they switch on fully when accounts, payments and
            platform connections go live.
          </p>
        </header>

        <ol className="relative mt-12 space-y-10 border-l border-zinc-900/10 pl-6 dark:border-white/10 sm:pl-8">
          {ENTRIES.map((entry) => (
            <li key={`${entry.date}-${entry.title}`} className="relative">
              <span
                aria-hidden
                className="absolute -left-[31px] top-1.5 h-3 w-3 rounded-full bg-red-600 ring-4 ring-zinc-50 dark:ring-black sm:-left-[39px]"
              />
              <p className="text-xs font-semibold uppercase tracking-wide text-zinc-500">
                {entry.date}
              </p>
              <h2 className="mt-1 flex flex-wrap items-center gap-2 text-xl font-bold tracking-tight text-zinc-900 dark:text-white">
                {entry.title}
                <span
                  className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                    entry.tag === "New"
                      ? "bg-red-600/10 text-red-700 dark:text-red-300"
                      : "bg-violet-600/10 text-violet-700 dark:text-violet-300"
                  }`}
                >
                  {entry.tag}
                </span>
              </h2>
              <ul className="mt-3 list-disc space-y-2 pl-5 leading-relaxed text-zinc-600 dark:text-zinc-400">
                {entry.points.map((point) => (
                  <li key={point}>{point}</li>
                ))}
              </ul>
            </li>
          ))}
        </ol>

        <MarketingFooter />
      </div>
    </div>
  );
}
