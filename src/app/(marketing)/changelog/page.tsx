
import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import MarketingFooter from "@/components/MarketingFooter";
import ThemeToggle from "@/components/ThemeToggle";
import { CHANGELOG_ENTRIES } from "@/lib/changelog";

export const metadata: Metadata = {
  title: "What's new",
  description:
    "Postbeam changelog — new features, improvements and fixes, newest first.",
};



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
          {CHANGELOG_ENTRIES.map((entry) => (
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
