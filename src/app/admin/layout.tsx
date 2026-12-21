"use client";

/**
 * admin/layout.tsx — the STANDALONE Admin Console shell.
 *
 * Admin stands on its own, separate from the member app:
 * no member sidebar, no app navigation, its own top bar and
 * pattern. The member app lives in (app)/; this console is
 * its own part of Postbeam at /admin, owner sign-in only
 * (enforced in page.tsx — anyone else gets page-not-found).
 */

import Image from "next/image";
import Link from "next/link";
import { signOut, useSession } from "@/lib/useSession";

const NAV = [
  { href: "#overview", label: "Overview" },
  { href: "#members", label: "Members" },
  { href: "#tickets", label: "Support tickets" },
];

export default function AdminLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  const session = useSession();
  return (
    <div className="min-h-screen bg-zinc-100 text-zinc-900 dark:bg-[#0a0a0c] dark:text-white">
      {/* Distinct console pattern: red grid glow, unlike the app */}
      <div
        aria-hidden
        className="pointer-events-none fixed inset-0 opacity-[0.5] dark:opacity-100"
        style={{
          background:
            "radial-gradient(720px 320px at 50% -80px, rgba(225,29,46,0.22), transparent 70%), linear-gradient(rgba(225,29,46,0.05) 1px, transparent 1px), linear-gradient(90deg, rgba(225,29,46,0.05) 1px, transparent 1px)",
          backgroundSize: "auto, 44px 44px, 44px 44px",
        }}
      />
      <header className="sticky top-0 z-40 border-b border-red-600/25 bg-white/85 backdrop-blur dark:bg-black/80">
        <div className="mx-auto flex w-full max-w-6xl flex-wrap items-center gap-x-4 gap-y-2 px-5 py-3 sm:px-8">
          <span className="flex items-center gap-3">
            <Image
              src="/postbeam-logo.jpg"
              alt=""
              width={38}
              height={38}
              className="rounded-xl ring-2 ring-red-600/50"
            />
            <span className="leading-tight">
              <span className="block text-sm font-extrabold uppercase tracking-[0.18em]">
                Postbeam <span className="text-red-600 dark:text-red-500">Admin</span>
              </span>
              <span className="block text-[11px] font-medium uppercase tracking-widest text-zinc-500">
                Owner console · separate from the app
              </span>
            </span>
          </span>

          <nav aria-label="Admin console" className="order-3 flex w-full gap-1 sm:order-none sm:w-auto sm:flex-1 sm:justify-center">
            {NAV.map((item) => (
              <a
                key={item.href}
                href={item.href}
                className="rounded-full px-3.5 py-1.5 text-sm font-medium text-zinc-600 transition hover:bg-red-500/10 hover:text-red-700 dark:text-zinc-300 dark:hover:text-red-300"
              >
                {item.label}
              </a>
            ))}
          </nav>

          <span className="ml-auto flex items-center gap-2 sm:ml-0">
            {session?.isOwner && (
              <span className="hidden max-w-[200px] truncate text-xs text-zinc-500 lg:block" title={session.user?.email}>
                {session.user?.email}
              </span>
            )}
            <Link
              href="/dashboard"
              className="rounded-full border border-zinc-900/15 px-3.5 py-1.5 text-sm font-medium transition hover:bg-zinc-900/5 dark:border-white/15 dark:hover:bg-white/5"
            >
              ← Back to app
            </Link>
            <button
              type="button"
              onClick={() => void signOut()}
              className="rounded-full bg-red-600 px-3.5 py-1.5 text-sm font-semibold text-white transition hover:bg-red-500"
            >
              Sign out
            </button>
          </span>
        </div>
      </header>

      <main className="relative mx-auto w-full max-w-6xl px-5 pb-24 pt-8 sm:px-8">
        {children}
      </main>

      <footer className="relative border-t border-zinc-900/10 py-6 text-center text-xs text-zinc-500 dark:border-white/10">
        Postbeam Admin Console — owner only. Members never see this place.
      </footer>
    </div>
  );
}
