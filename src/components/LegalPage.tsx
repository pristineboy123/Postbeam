/**
 * LegalPage.tsx — shared shell for the public legal pages
 * (/privacy and /terms): top bar with logo + theme switch,
 * title, effective date, a plain-English summary box, then
 * the numbered sections, then the marketing footer.
 *
 * No sidebar — these are public pages anyone can read.
 * Sections are passed in as data so each page file is just
 * words, and the styling lives in one place.
 */

import Image from "next/image";
import Link from "next/link";
import type { ReactNode } from "react";
import MarketingFooter from "@/components/MarketingFooter";
import ThemeToggle from "@/components/ThemeToggle";

export interface LegalSection {
  heading: string;
  /** Paragraphs and/or lists for this section. */
  body: ReactNode;
}

export default function LegalPage({
  title,
  intro,
  summary,
  sections,
}: {
  title: string;
  /** One short paragraph under the title. */
  intro: ReactNode;
  /** Bullet points for the plain-English summary box. */
  summary: string[];
  sections: LegalSection[];
}) {
  return (
    <div className="relative min-h-screen overflow-hidden bg-zinc-50 dark:bg-black">
      {/* Same soft red glow as the landing page */}
      <div aria-hidden className="landing-bg pointer-events-none absolute inset-0" />

      <div className="relative mx-auto w-full max-w-3xl px-5 pb-16 pt-8 sm:px-8">
        {/* Top bar: logo home link + theme switch */}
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
            {title}
          </h1>
          <p className="mt-3 text-sm font-medium text-zinc-500 dark:text-zinc-400">
            Effective December 2026
          </p>
          <p className="mt-5 leading-relaxed text-zinc-600 dark:text-zinc-400">
            {intro}
          </p>
        </header>

        {/* Plain-English summary — the short version first */}
        <section
          aria-label="Plain-English summary"
          className="mt-8 rounded-3xl border border-red-500/30 bg-red-500/[0.06] p-6 dark:bg-red-500/[0.08]"
        >
          <h2 className="text-base font-semibold text-zinc-900 dark:text-white">
            The short version, in plain English
          </h2>
          <ul className="mt-3 list-disc space-y-2 pl-5 text-sm leading-relaxed text-zinc-700 dark:text-zinc-300">
            {summary.map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ul>
          <p className="mt-3 text-xs text-zinc-500 dark:text-zinc-400">
            This summary is a friendly overview — the full sections below are
            the actual policy.
          </p>
        </section>

        {/* Numbered sections */}
        <div className="mt-10 space-y-10">
          {sections.map((section, i) => (
            <section key={section.heading}>
              <h2 className="text-xl font-bold tracking-tight text-zinc-900 dark:text-white">
                {i + 1}. {section.heading}
              </h2>
              <div className="mt-3 space-y-3 leading-relaxed text-zinc-600 dark:text-zinc-400 [&_a]:font-medium [&_a]:text-red-600 [&_a]:underline [&_a]:decoration-red-500/50 [&_a]:underline-offset-4 hover:[&_a]:text-red-500 dark:[&_a]:text-red-400 [&_li]:ml-5 [&_li]:list-disc [&_strong]:font-semibold [&_strong]:text-zinc-800 dark:[&_strong]:text-zinc-200">
                {section.body}
              </div>
            </section>
          ))}
        </div>

        <MarketingFooter />
      </div>
    </div>
  );
}
