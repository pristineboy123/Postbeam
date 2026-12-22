"use client";

/**
 * (marketing)/page.tsx — the landing page, at "/".
 *
 * This is the first page a visitor sees: logo, headline,
 * Google / Apple sign-in buttons, and poster cards for the
 * platforms (X + LinkedIn shown as coming soon). It has NO sidebar (that only wraps the
 * (app) pages).
 *
 * "use client" because the sign-in card checks the Google
 * session and shows notices. Google sign-in is live
 * (/api/auth/google/start); Apple is coming soon. We never
 * collect passwords here.
 */

import Image from "next/image";
import Link from "next/link";
import { Suspense, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { useCurrency } from "@/lib/currency";
import CurrencySelector from "@/components/CurrencySelector";
import Avatar from "@/components/Avatar";
import MarketingFooter from "@/components/MarketingFooter";
import ThemeToggle from "@/components/ThemeToggle";
import PlatformIcon from "@/components/PlatformIcon";
import PosterVideo from "@/components/PosterVideo";
import { PLATFORMS, type PlatformId } from "@/lib/types";
import { GOOGLE_SIGN_IN_URL, signOut, useSession } from "@/lib/useSession";

/* ---------- Sign-in brand icons (inline SVG) ----------
   Platform logos are real images — see PlatformIcon.tsx. */

function GoogleIcon() {
  // The official-style multicolour "G", drawn with 4 paths.
  return (
    <svg viewBox="0 0 24 24" className="h-5 w-5" aria-hidden>
      <path fill="#4285F4" d="M23.5 12.27c0-.85-.08-1.66-.22-2.45H12v4.64h6.45a5.52 5.52 0 0 1-2.4 3.62v3h3.87c2.26-2.09 3.58-5.16 3.58-8.81z" />
      <path fill="#34A853" d="M12 24c3.24 0 5.96-1.07 7.94-2.91l-3.87-3c-1.08.72-2.45 1.15-4.07 1.15-3.13 0-5.78-2.11-6.73-4.96H1.29v3.1A12 12 0 0 0 12 24z" />
      <path fill="#FBBC05" d="M5.27 14.28A7.2 7.2 0 0 1 4.89 12c0-.79.14-1.56.38-2.28V6.62H1.29a12 12 0 0 0 0 10.76l3.98-3.1z" />
      <path fill="#EA4335" d="M12 4.76c1.76 0 3.35.61 4.6 1.8l3.42-3.42A11.98 11.98 0 0 0 12 0 12 12 0 0 0 1.29 6.62l3.98 3.1C6.22 6.87 8.87 4.76 12 4.76z" />
    </svg>
  );
}

function AppleIcon() {
  return (
    <svg viewBox="0 0 24 24" className="h-5 w-5 fill-current" aria-hidden>
      <path d="M17.05 12.54c-.03-2.89 2.36-4.27 2.47-4.34-1.35-1.97-3.44-2.24-4.18-2.27-1.78-.18-3.47 1.05-4.37 1.05-.9 0-2.29-1.02-3.77-1-1.94.03-3.72 1.13-4.72 2.86-2.01 3.49-.51 8.66 1.45 11.5.96 1.39 2.1 2.94 3.6 2.88 1.45-.06 2-.93 3.74-.93s2.24.93 3.77.9c1.56-.02 2.55-1.41 3.5-2.8 1.1-1.61 1.56-3.17 1.58-3.25-.03-.02-3.04-1.17-3.07-4.6zM14.16 4.06c.8-.97 1.34-2.31 1.19-3.65-1.15.05-2.55.77-3.38 1.74-.74.86-1.39 2.23-1.22 3.55 1.29.1 2.6-.65 3.41-1.64z" />
    </svg>
  );
}





/* ---------- Platform poster cards ---------- */

/**
 * One entry per platform. To add a platform later, add one
 * object here — the poster card renders itself from the data.
 * Gradients use each platform's brand colours.
 */
const POSTERS = [
  {
    name: "YouTube",
    benefit: "Shorts & long videos",
    views: "1.2M views",
    gradient: "from-red-600 via-red-700 to-zinc-950",
    id: "youtube" as PlatformId,
    video: "/posters/youtube.mp4",
    videoPoster: "/posters/youtube.jpg",
    videoTitle: "She Invented Monopoly. She Got $500",
    tilt: "sm:-rotate-2",
  },
  {
    name: "TikTok",
    benefit: "For You feed ready",
    views: "890K views",
    gradient: "from-zinc-900 via-zinc-800 to-teal-950",
    id: "tiktok" as PlatformId,
    video: "/posters/tiktok.mp4",
    videoPoster: "/posters/tiktok.jpg",
    videoTitle: "He Dug a Tunnel Into a Bank Vault",
    tilt: "sm:rotate-1 sm:translate-y-3",
  },
  {
    name: "Instagram",
    benefit: "Reels that travel",
    views: "640K views",
    gradient: "from-fuchsia-600 via-rose-500 to-amber-500",
    id: "instagram" as PlatformId,
    video: "/posters/instagram.mp4",
    videoPoster: "/posters/instagram.jpg",
    videoTitle: "He Put a Bronze Ball in a Dragon's Mouth",
    tilt: "sm:-rotate-1",
  },
  {
    name: "Facebook",
    benefit: "Pages & Reels",
    views: "410K views",
    gradient: "from-blue-600 via-blue-700 to-indigo-950",
    id: "facebook" as PlatformId,
    video: "/posters/facebook.mp4",
    videoPoster: "/posters/facebook.jpg",
    videoTitle: "The Rise and Fall of the Roman Empire",
    tilt: "sm:rotate-2 sm:translate-y-3",
  },
  {
    name: "X",
    benefit: "Posts that travel fast",
    comingSoon: true,
    views: "520K views",
    gradient: "from-zinc-800 via-zinc-900 to-black",
    id: "x" as PlatformId,
    video: "/posters/x.mp4",
    videoPoster: "/posters/x.jpg",
    videoTitle: "He Put a Spike on Every Steering Wheel",
    tilt: "sm:-rotate-2",
  },
  {
    name: "LinkedIn",
    benefit: "Reach professionals",
    comingSoon: true,
    views: "280K views",
    gradient: "from-sky-600 via-[#0a66c2] to-blue-950",
    id: "linkedin" as PlatformId,
    video: "/posters/linkedin.mp4",
    videoPoster: "/posters/linkedin.jpg",
    videoTitle: "How to Save Your First $10,000",
    tilt: "sm:rotate-1 sm:translate-y-3",
  },
];

function PosterCard({
  poster,
  index,
}: {
  poster: (typeof POSTERS)[number];
  index: number;
}) {
  return (
    <article
      className={`fade-up group relative aspect-[3/4] w-full overflow-hidden rounded-[2rem] bg-gradient-to-b ${poster.gradient} p-6 shadow-2xl shadow-black/60 sm:p-7 ring-1 ring-white/15 transition duration-300 hover:-translate-y-2 hover:rotate-0 ${poster.tilt} ${"comingSoon" in poster && poster.comingSoon ? "" : ""}`}
      style={{ animationDelay: `${0.35 + index * 0.1}s` }}
    >
      {/* Muted looping video fills the box. Files have no
          audio track, so voice can never play. */}
      <PosterVideo src={poster.video} poster={poster.videoPoster} title={poster.videoTitle} />
      <div className="absolute inset-x-0 top-0 h-1/4 bg-gradient-to-b from-black/50 to-transparent" aria-hidden />
      <div className="absolute inset-x-0 bottom-0 h-2/5 bg-gradient-to-t from-black/80 to-transparent" aria-hidden />

      <div className="relative flex h-full flex-col">
        <div className="flex items-start justify-between">
          <span className="drop-shadow-lg">
            <PlatformIcon id={poster.id} size={44} />
          </span>
          {"comingSoon" in poster && poster.comingSoon ? (
            <span className="rounded-full bg-amber-400 px-3 py-1.5 text-xs font-bold text-zinc-950 ring-1 ring-amber-200">
              Coming soon
            </span>
          ) : (
            <span className="rounded-full bg-black/40 px-3 py-1.5 text-xs font-medium text-white/90 ring-1 ring-white/20">
              {poster.views}
            </span>
          )}
        </div>

        <div className="flex-1" />

        <div>
          <p className="text-sm font-medium text-white/80">{poster.videoTitle}</p>
          <h3 className="mt-1 text-3xl font-bold tracking-tight text-white">{poster.name}</h3>
          <p className="mt-1 text-base text-white/85">{poster.benefit}</p>
          <div className="mt-5 h-1.5 overflow-hidden rounded-full bg-white/25">
            <div className="h-full w-2/3 rounded-full bg-white" />
          </div>
        </div>
      </div>
    </article>
  );
}

/* ---------- Feature cards ---------- */

const FEATURES = [
  {
    title: "Upload once",
    text: "One video file, one title, one caption. Postbeam prepares it for every platform you pick.",
    icon: "⬆",
  },
  {
    title: "Schedule or post instantly",
    text: "Send it live right now, or set the exact date and time and let your queue handle the rest.",
    icon: "◷",
  },
  {
    title: "One calendar for everything",
    text: "See your whole week across YouTube, TikTok, Instagram and Facebook in a single view — X and LinkedIn coming soon.",
    icon: "▦",
  },
];

/* ---------- Referral banner (?ref=<handle>) ---------- */

/**
 * Shown when a visitor arrives through an invite link like
 * "/?ref=pristine". Stores the code in localStorage
 * ("postbeam-ref") so the reward can be applied at upgrade
 * once billing connects.
 *
 * useSearchParams needs a <Suspense> boundary around it so the
 * rest of the landing page can still be prerendered statically
 * (Next 16 docs: use-search-params).
 */
function ReferralBanner() {
  const searchParams = useSearchParams();
  // Clean the handle: no leading @, no spaces, sensible length.
  const ref = (searchParams.get("ref") ?? "")
    .trim()
    .replace(/^@+/, "")
    .slice(0, 40);

  useEffect(() => {
    if (!ref) return;
    try {
      localStorage.setItem("postbeam-ref", ref);
    } catch {
      // Private browsing can block localStorage — the banner
      // still shows, the code just won't be remembered.
    }
  }, [ref]);

  if (!ref) return null;

  return (
    <div
      role="status"
      className="fade-up mx-auto mb-10 flex max-w-2xl flex-wrap items-center justify-center gap-x-2 gap-y-1 rounded-full border border-red-500/40 bg-red-500/10 px-5 py-3 text-center text-sm text-red-800 dark:text-red-100"
    >
      <span aria-hidden>🎁</span>
      <span>
        Invited by <strong className="font-semibold">@{ref}</strong> —
        subscribe to the Creator or Professional plan and{" "}
        <strong className="font-semibold">
          @{ref} earns a free month once
        </strong>{" "}
        <span className="text-red-600/80 dark:text-red-300/80">(rewards activate with payments)</span>
      </span>
    </div>
  );
}

/** Sign-in result banner, from /api/auth/google/callback redirects. */
function AuthBanner() {
  const searchParams = useSearchParams();
  const auth = searchParams.get("auth");
  const deleted = searchParams.get("deleted");
  const messages: Record<string, string> = {
    cancelled: "Google sign-in was cancelled — no account was created.",
    error: "Google sign-in did not finish. Please try again.",
    "invalid-state":
      "That sign-in link expired. Click Continue with Google to try again.",
    "not-configured":
      "Google sign-in is not configured on this server yet (missing Google keys).",
  };
  if (deleted === "1") {
    return (
      <div
        role="status"
        className="fade-up mx-auto mb-10 flex max-w-2xl flex-wrap items-center justify-center gap-x-2 gap-y-1 rounded-full border border-emerald-500/40 bg-emerald-500/10 px-5 py-3 text-center text-sm text-emerald-800 dark:text-emerald-100"
      >
        <span aria-hidden>✓</span>
        <span>Your Postbeam account was deleted. You can create a new one anytime.</span>
      </div>
    );
  }
  if (!auth || !messages[auth]) return null;
  return (
    <div
      role="status"
      className="fade-up mx-auto mb-10 flex max-w-2xl flex-wrap items-center justify-center gap-x-2 gap-y-1 rounded-full border border-amber-500/40 bg-amber-500/10 px-5 py-3 text-center text-sm text-amber-800 dark:text-amber-100"
    >
      <span aria-hidden>⚠️</span>
      <span>{messages[auth]}</span>
    </div>
  );
}

/* ---------- Why creators switch ---------- */

/**
 * Benefit cards below the posters/features. Only true facts
 * about what Postbeam does — no testimonials, no user counts,
 * no invented stats.
 */
const BENEFITS = [
  {
    title: "4 platforms, one upload",
    text: "YouTube, TikTok, Instagram and Facebook from a single video, title and caption — instead of re-uploading the same Short four times. X and LinkedIn are coming soon.",
    icon: "✦",
  },
  {
    title: "Best-time suggestions",
    text: "Beam suggests when to post using each platform's peak scrolling windows, your own posting rhythm, and your timezone — and keeps new posts from clashing with ones already queued.",
    icon: "◷",
  },
  {
    title: "Title & hashtag suggestions",
    text: "Stuck on a title? Postbeam drafts hook-style title options and topic hashtags from your video and caption, which you can edit before anything goes out.",
    icon: "#",
  },
  {
    title: "One calendar for your whole week",
    text: "Every scheduled and posted video across all your platforms in a single view, so gaps and double-posts are obvious before your audience notices.",
    icon: "▦",
  },
];

/* ---------- FAQ ---------- */

const FAQS = [
  {
    question: "How much does Postbeam cost?",
    answer: "", // filled with regional prices in FaqAccordion
  },
  {
    question: "Which platforms can I post to?",
    answer:
      "YouTube, TikTok, Instagram and Facebook. X and LinkedIn are coming soon — they appear in the app with a “coming soon” badge and cannot be posted to yet. Connect each one from Accounts through its official sign-in; publishing approvals from Google, TikTok and Meta are in progress, so a platform may limit posts until its review approves Postbeam.",
  },
  {
    question: "How does scheduling work?",
    answer:
      "Upload a video once, write one title and caption, pick your platforms, then either post instantly or set the exact date and time. Your queue and calendar keep everything organised, and Beam can suggest a best time to post. Tap Post now and Postbeam publishes to your connected YouTube, TikTok and Facebook; Instagram publishing opens after Meta App Review, and scheduled cloud publishing is being connected.",
  },
  {
    question: "How do I sign in?",
    answer:
      "With Google — there are no Postbeam passwords to create, remember or leak. Click Continue with Google, pick your account, and you land on your dashboard. Apple sign-in is coming soon.",
  },
  {
    question: "When are X and LinkedIn launching?",
    answer:
      "They are coming soon. X charges per post through its API, so we are pausing it until we can price it fairly, and LinkedIn needs developer approval for posting permissions. When they launch, Professional will include both.",
  },
  {
    question: "Can I cancel anytime?",
    answer:
      "Yes. Paid plans cancel anytime from the billing page — you keep your paid features until the end of the period you already paid for, then continue on the Free plan. No lock-in, and your already-published videos stay on your platforms.",
  },
];

/** Accordion: one answer open at a time, buttons for a11y. */
function FaqAccordion() {
  const [openIndex, setOpenIndex] = useState<number | null>(0);
  const { fmt } = useCurrency();
  const faqs = FAQS.map((f, i) => i === 0 ? { ...f, answer: `Free is ${fmt(0)} (YouTube, 10 scheduled posts a month). Basic is ${fmt(8)}/month for YouTube + TikTok — new members pay ${fmt(1)} for the first month on monthly billing. Creator is ${fmt(21)}/month for all 4 video platforms with unlimited posts, and Professional is ${fmt(50)}/month with pro features (X and LinkedIn included when they launch). Yearly billing is 40% off. Prices show in your region's currency; change it with the selector above. Payments via Stripe are being connected, so nothing is charged yet.` } : f);

  return (
    <div className="mx-auto mt-8 max-w-3xl divide-y divide-zinc-900/[0.06] overflow-hidden rounded-3xl border border-zinc-900/10 bg-white/60 dark:divide-white/[0.06] dark:border-white/10 dark:bg-white/[0.03]">
      {faqs.map((faq, i) => {
        const open = openIndex === i;
        return (
          <div key={faq.question}>
            <h3>
              <button
                type="button"
                aria-expanded={open}
                onClick={() => setOpenIndex(open ? null : i)}
                className="flex w-full items-center justify-between gap-4 px-6 py-5 text-left font-semibold text-zinc-900 transition hover:bg-zinc-900/[0.02] focus:outline-none focus:ring-2 focus:ring-inset focus:ring-red-500 dark:text-white dark:hover:bg-white/[0.03]"
              >
                {faq.question}
                <span
                  aria-hidden
                  className={`shrink-0 text-red-600 transition-transform duration-300 dark:text-red-400 ${open ? "rotate-45" : ""}`}
                >
                  +
                </span>
              </button>
            </h3>
            {open && (
              <p className="px-6 pb-6 leading-relaxed text-zinc-600 dark:text-zinc-400">
                {faq.answer}
              </p>
            )}
          </div>
        );
      })}
    </div>
  );
}

/* ---------- The landing page itself ---------- */

export default function LandingPage() {
  // Apple is coming soon — its button shows an honest notice.
  // Google sign-in is live and goes straight to Google.
  const [notice, setNotice] = useState<string | null>(null);
  const session = useSession();

  return (
    <div className="relative min-h-screen overflow-hidden bg-zinc-50 dark:bg-black">
      {/* Background: deep charcoal with a red glow behind the logo,
          sampled from the logo's brand red (#e11d2e). */}
      {/* Backdrop gradient lives in globals.css (.landing-bg)
          so it can change with the theme. */}
      <div aria-hidden className="landing-bg pointer-events-none absolute inset-0" />

      {/* Theme switch, top-right */}
      <div className="absolute right-5 top-5 z-10 sm:right-8 sm:top-8">
        <ThemeToggle />
      </div>

      <div className="relative mx-auto w-full max-w-7xl px-5 pb-16 pt-14 sm:px-8 sm:pt-20">
        {/* Invite banner, only when the URL has ?ref=<handle>.
            Suspense keeps the rest of the page static. */}
        <Suspense fallback={null}>
          <ReferralBanner />
          <AuthBanner />
        </Suspense>

        {/* Hero: logo top-middle, headline, sign-in card */}
        <header className="flex flex-col items-center text-center">
          <div className="fade-up relative">
            <div
              aria-hidden
              className="absolute -inset-6 rounded-full bg-red-600/30 blur-3xl"
            />
            <Image
              src="/postbeam-logo.jpg"
              alt="Postbeam logo"
              width={112}
              height={112}
              priority
              className="relative h-24 w-24 rounded-[1.75rem] object-cover shadow-2xl shadow-red-950/60 ring-1 ring-white/15 sm:h-28 sm:w-28"
            />
          </div>

          <p
            className="fade-up mt-6 text-sm font-semibold uppercase tracking-[0.3em] text-red-600 dark:text-red-400"
            style={{ animationDelay: "0.05s" }}
          >
            Postbeam
          </p>

          <h1
            className="fade-up mt-3 max-w-3xl text-[2.375rem] font-extrabold leading-[1.08] tracking-tight text-zinc-900 dark:text-white sm:text-[3.875rem]"
            style={{ animationDelay: "0.1s" }}
          >
            Beam your videos to{" "}
            <span className="bg-gradient-to-r from-red-500 via-rose-400 to-red-600 bg-clip-text text-transparent">
              every platform
            </span>
          </h1>

          <p
            className="fade-up mt-5 max-w-xl text-base leading-relaxed text-zinc-600 dark:text-zinc-400 sm:text-lg"
            style={{ animationDelay: "0.15s" }}
          >
            One upload, scheduled or posted instantly to YouTube, TikTok,
            Instagram and Facebook. X and LinkedIn coming soon.
          </p>

          {/* Sign-in card */}
          <div
            className="fade-up mt-9 w-full max-w-sm rounded-3xl border border-zinc-900/10 bg-white/70 p-5 shadow-2xl shadow-zinc-900/10 backdrop-blur dark:border-white/10 dark:bg-white/[0.04] dark:shadow-black/60"
            style={{ animationDelay: "0.2s" }}
          >
            {/* New members start with the red Postbeam P as
                their profile picture (see Avatar.tsx). */}
            <div className="flex flex-col items-center">
              <Avatar
                src={session?.user?.picture}
                name={session?.user?.name ?? "New member"}
                size={48}
              />
              <p className="mt-3 text-sm font-medium text-zinc-700 dark:text-zinc-300">
                {session?.signedIn
                  ? `You're signed in${session.user?.name ? `, ${session.user.name}` : ""}`
                  : "Create your account"}
              </p>
              <p className="mt-0.5 max-w-full truncate text-xs text-zinc-500">
                {session?.signedIn
                  ? session.user?.email
                  : "Your profile starts with the Postbeam"}
              </p>
            </div>

            {session?.signedIn ? (
              <>
                <Link
                  href="/dashboard"
                  className="mt-5 flex w-full items-center justify-center gap-3 rounded-full bg-red-600 px-5 py-3 text-sm font-semibold text-white shadow transition hover:bg-red-500 focus:outline-none focus:ring-2 focus:ring-red-500 focus:ring-offset-2 focus:ring-offset-white dark:focus:ring-offset-black"
                >
                  Open your dashboard →
                </Link>
              </>
            ) : (
              <a
                href={GOOGLE_SIGN_IN_URL}
                className="mt-5 flex w-full items-center justify-center gap-3 rounded-full bg-white px-5 py-3 text-sm font-semibold text-zinc-900 shadow transition hover:bg-zinc-100 focus:outline-none focus:ring-2 focus:ring-red-500 focus:ring-offset-2 focus:ring-offset-white dark:focus:ring-offset-black"
              >
                <GoogleIcon />
                Continue with Google
              </a>
            )}

            {!session?.signedIn && (
            <button
              type="button"
              onClick={() => setNotice("Apple")}
              className="mt-3 flex w-full items-center justify-center gap-3 rounded-full bg-black px-5 py-3 text-sm font-semibold text-white ring-1 ring-white/30 transition hover:bg-zinc-900 focus:outline-none focus:ring-2 focus:ring-red-500 focus:ring-offset-2 focus:ring-offset-white dark:focus:ring-offset-black"
            >
              <AppleIcon />
              Continue with Apple
            </button>
            )}

            {session?.signedIn && (
              <button
                type="button"
                onClick={() => void signOut()}
                className="mt-3 w-full rounded-full px-5 py-2 text-sm font-medium text-zinc-600 transition hover:bg-zinc-900/5 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-white/5 dark:hover:text-white"
              >
                Sign out
              </button>
            )}

            {notice && (
              <div
                role="status"
                className="mt-4 rounded-2xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-left text-sm leading-relaxed text-red-800 dark:text-red-100"
              >
                {notice} sign-in is coming soon — it needs an Apple
                Developer account first. Google sign-in above works
                now.
              </div>
            )}

            {!session?.signedIn && (
              <p className="mt-4 text-xs text-zinc-500">
                Free to start · No credit card
              </p>
            )}
          </div>
        </header>

        {/* Platform posters */}
        <section
          aria-label="Platforms Postbeam posts to"
          className="mx-auto mt-16 grid max-w-6xl grid-cols-2 gap-4 sm:mt-20 sm:gap-6 md:grid-cols-3 lg:gap-8"
        >
          {POSTERS.map((poster, i) => (
            <PosterCard key={poster.name} poster={poster} index={i} />
          ))}
        </section>

        {/* Features */}
        <section className="mt-16 grid gap-4 sm:mt-20 md:grid-cols-3">
          {FEATURES.map((feature, i) => (
            <article
              key={feature.title}
              className="fade-up rounded-3xl border border-zinc-900/10 bg-white/60 p-6 transition hover:border-red-500/40 hover:bg-white dark:border-white/10 dark:bg-white/[0.03] dark:hover:bg-white/[0.05]"
              style={{ animationDelay: `${0.7 + i * 0.1}s` }}
            >
              <span
                aria-hidden
                className="flex h-11 w-11 items-center justify-center rounded-2xl bg-red-600/15 text-lg text-red-600 ring-1 ring-red-500/30 dark:text-red-400"
              >
                {feature.icon}
              </span>
              <h2 className="mt-4 text-lg font-semibold text-zinc-900 dark:text-white">
                {feature.title}
              </h2>
              <p className="mt-1.5 text-sm leading-relaxed text-zinc-600 dark:text-zinc-400">
                {feature.text}
              </p>
            </article>
          ))}
        </section>

        {/* Why creators switch — true product benefits only,
            no testimonials or invented numbers. */}
        <section className="mt-20 sm:mt-24">
          <h2 className="text-center text-3xl font-extrabold tracking-tight text-zinc-900 dark:text-white sm:text-4xl">
            Why creators switch
          </h2>
          <p className="mx-auto mt-3 max-w-xl text-center leading-relaxed text-zinc-600 dark:text-zinc-400">
            Posting the same video everywhere by hand eats the hours you
            should spend making the next one. Postbeam does the beaming.
          </p>
          <div className="mt-10 grid gap-4 sm:grid-cols-2">
            {BENEFITS.map((benefit) => (
              <article
                key={benefit.title}
                className="rounded-3xl border border-zinc-900/10 bg-white/60 p-6 transition hover:border-red-500/40 hover:bg-white dark:border-white/10 dark:bg-white/[0.03] dark:hover:bg-white/[0.05]"
              >
                <span
                  aria-hidden
                  className="flex h-11 w-11 items-center justify-center rounded-2xl bg-red-600/15 text-lg text-red-600 ring-1 ring-red-500/30 dark:text-red-400"
                >
                  {benefit.icon}
                </span>
                <h3 className="mt-4 text-lg font-semibold text-zinc-900 dark:text-white">
                  {benefit.title}
                </h3>
                <p className="mt-1.5 text-sm leading-relaxed text-zinc-600 dark:text-zinc-400">
                  {benefit.text}
                </p>
              </article>
            ))}
          </div>
        </section>

        {/* Platform logos row */}
        <section aria-label="Platforms" className="mt-16 sm:mt-20">
          <p className="text-center text-sm font-semibold uppercase tracking-[0.25em] text-zinc-500 dark:text-zinc-400">
            One upload, beamed to
          </p>
          <ul className="mt-6 flex flex-wrap items-start justify-center gap-x-8 gap-y-6 sm:gap-x-12">
            {PLATFORMS.map((platform) => (
              <li
                key={platform.id}
                className={`flex w-20 flex-col items-center gap-2 text-center ${platform.comingSoon ? "opacity-70 saturate-50" : ""}`}
              >
                <PlatformIcon id={platform.id} size={44} />
                <span className="text-sm font-medium text-zinc-700 dark:text-zinc-300">
                  {platform.name}
                </span>
                {platform.comingSoon && (
                  <span className="rounded-full bg-amber-400 px-2 py-0.5 text-[10px] font-bold text-zinc-950">
                    Coming soon
                  </span>
                )}
              </li>
            ))}
          </ul>
        </section>

        {/* FAQ */}
        <section className="mt-20 sm:mt-24">
          <h2 className="text-center text-3xl font-extrabold tracking-tight text-zinc-900 dark:text-white sm:text-4xl">
            Questions, answered
          </h2>
          <div className="mt-4 flex justify-center"><CurrencySelector /></div>
          <FaqAccordion />
          <p className="mt-6 text-center text-sm text-zinc-500 dark:text-zinc-400">
            Still curious?{" "}
            <Link
              href="/support"
              className="font-medium text-red-600 underline decoration-red-500/50 underline-offset-4 hover:text-red-500 dark:text-red-400"
            >
              Ask Support
            </Link>{" "}
            or see{" "}
            <Link
              href="/status"
              className="font-medium text-red-600 underline decoration-red-500/50 underline-offset-4 hover:text-red-500 dark:text-red-400"
            >
              what&apos;s live on the status page
            </Link>
            .
          </p>
        </section>

        <MarketingFooter />
      </div>
    </div>
  );
}
