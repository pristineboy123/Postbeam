"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useState, type ComponentType } from "react";
import {
  DashboardIcon,
  ProfileIcon,
  ReferralIcon,
  SupportIcon,
  type IconProps,
} from "@/components/icons";
import { signOut, useSession } from "@/lib/useSession";

const NAV: { href: string; label: string; Icon: ComponentType<IconProps> }[] = [
  { href: "#overview", label: "Overview", Icon: DashboardIcon },
  { href: "#members", label: "Members", Icon: ProfileIcon },
  { href: "#tickets", label: "Support tickets", Icon: SupportIcon },
  { href: "#referrals", label: "Referrals", Icon: ReferralIcon },
];

function Brand({ compact = false, onClick }: { compact?: boolean; onClick?: () => void }) {
  return (
    <Link href="/dashboard" onClick={onClick} aria-label="Postbeam — go to dashboard" title="Dashboard" className="flex min-w-0 items-center gap-2.5 rounded-xl transition hover:opacity-80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-600/60">
      <Image
        src="/postbeam-logo.jpg"
        alt=""
        width={compact ? 34 : 38}
        height={compact ? 34 : 38}
        className={`${compact ? "h-[34px] w-[34px]" : "h-[38px] w-[38px]"} shrink-0 rounded-xl object-cover ring-2 ring-red-600/50`}
      />
      <span className="min-w-0 leading-tight">
        <span className="block truncate text-sm font-extrabold uppercase tracking-[0.18em]">
          Postbeam <span className="text-red-600 dark:text-red-500">Admin</span>
        </span>
        {!compact && (
          <span className="block text-[11px] font-medium uppercase tracking-widest text-zinc-500">
            Owner console · separate from the app
          </span>
        )}
      </span>
    </Link>
  );
}

export default function AdminLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  const session = useSession();
  const [open, setOpen] = useState(false);

  useEffect(() => {
    document.body.style.overflow = open ? "hidden" : "";
    return () => {
      document.body.style.overflow = "";
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  const email = session?.user?.email;

  return (
    <div className="min-h-screen bg-zinc-100 text-zinc-900 dark:bg-[#0a0a0c] dark:text-white">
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
        <div className="mx-auto flex w-full max-w-6xl items-center gap-3 px-4 py-3 sm:px-8 md:gap-x-4">
          <button
            type="button"
            onClick={() => setOpen(true)}
            aria-label="Open menu"
            aria-expanded={open}
            className="rounded-xl border border-zinc-900/10 px-3 py-2 text-lg leading-none text-zinc-800 dark:border-white/15 dark:text-white md:hidden"
          >
            ☰
          </button>

          <span className="md:hidden">
            <Brand compact />
          </span>
          <span className="hidden md:block">
            <Brand />
          </span>

          <nav
            aria-label="Admin console"
            className="hidden flex-1 justify-center gap-1 md:flex"
          >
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

          <span className="ml-auto hidden items-center gap-2 md:flex">
            {session?.isOwner && email && (
              <span
                className="hidden max-w-[200px] truncate text-xs text-zinc-500 lg:block"
                title={email}
              >
                {email}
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

      {open && (
        <button
          type="button"
          aria-label="Close menu"
          onClick={() => setOpen(false)}
          className="fixed inset-0 z-40 bg-black/50 md:hidden"
        />
      )}
      <aside
        aria-label="Admin menu"
        aria-hidden={!open}
        className={`fixed inset-y-0 left-0 z-50 flex h-full w-72 max-w-[85vw] flex-col overflow-y-auto border-r border-zinc-900/10 bg-white shadow-2xl transition-transform duration-300 dark:border-white/10 dark:bg-zinc-950 ${
          open ? "translate-x-0" : "-translate-x-full"
        } md:hidden`}
      >
        <div className="flex items-center gap-3 px-5 py-5">
          <div className="min-w-0 flex-1">
            <Brand onClick={() => setOpen(false)} />
          </div>
          <button
            type="button"
            onClick={() => setOpen(false)}
            aria-label="Close menu"
            className="rounded-xl border border-zinc-900/10 px-3 py-2 text-base leading-none text-zinc-800 dark:border-white/15 dark:text-white"
          >
            ✕
          </button>
        </div>

        <nav aria-label="Admin console" className="flex flex-col gap-1 px-3 pb-2">
          {NAV.map((item) => (
            <a
              key={item.href}
              href={item.href}
              onClick={() => setOpen(false)}
              className="flex shrink-0 items-center gap-3 whitespace-nowrap rounded-xl px-3 py-2.5 text-sm font-medium text-zinc-600 transition hover:bg-red-500/10 hover:text-red-700 dark:text-zinc-400 dark:hover:text-red-300"
            >
              <item.Icon className="h-5 w-5 shrink-0" />
              <span>{item.label}</span>
            </a>
          ))}
        </nav>

        <div className="mx-3 mt-4 border-t border-zinc-900/10 pt-4 dark:border-white/10">
          <Link
            href="/dashboard"
            onClick={() => setOpen(false)}
            className="flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium text-zinc-600 transition hover:bg-zinc-900/5 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-white/5 dark:hover:text-white"
          >
            <span aria-hidden>←</span>
            <span>Back to app</span>
          </Link>
        </div>

        <div className="mx-5 mb-6 mt-auto pt-8">
          {email && (
            <p className="mb-3 truncate text-xs text-zinc-500" title={email}>
              {email}
            </p>
          )}
          <button
            type="button"
            onClick={() => void signOut()}
            className="w-full rounded-full bg-red-600 px-3.5 py-2.5 text-sm font-semibold text-white transition hover:bg-red-500"
          >
            Sign out
          </button>
        </div>
      </aside>

      <main className="relative mx-auto w-full max-w-6xl px-5 pb-24 pt-8 sm:px-8">
        {children}
      </main>

      <footer className="relative border-t border-zinc-900/10 py-6 text-center text-xs text-zinc-500 dark:border-white/10">
        Postbeam Admin Console — owner only. Members never see this place.
      </footer>
    </div>
  );
}
