"use client";

/**
 * Sidebar.tsx — the left navigation.
 *
 * "use client" at the top means this component runs in the browser.
 * We need that because it uses `usePathname()` to know which page
 * we are on, so it can highlight the active link.
 */

import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import Avatar from "@/components/Avatar";
import ThemeToggle from "@/components/ThemeToggle";
import { OPEN_SHORTCUTS_EVENT } from "@/components/Shortcuts";
import { planInfo } from "@/lib/plan";
import { clearLegacyOwnerUnlock } from "@/lib/owner";
import { usePlan } from "@/lib/usePlan";
import { useProfile } from "@/lib/useProfile";
import { GOOGLE_SIGN_IN_URL, signOut, useSession } from "@/lib/useSession";
import {
  AccountsIcon,
  AdminIcon,
  AnalyticsIcon,
  BillingIcon,
  CalendarIcon,
  CreatePostIcon,
  DashboardIcon,
  PostsIcon,
  ProfileIcon,
  SupportIcon,
  type IconProps,
} from "@/components/icons";
import { useEffect, useState, type ComponentType } from "react";

// Professional stroke icons (components/icons.tsx) — one per item,
// all 20px, inheriting the link colour so the active item's icon
// and label light up together.
const LINKS: { href: string; label: string; Icon: ComponentType<IconProps> }[] = [
  { href: "/dashboard", label: "Dashboard", Icon: DashboardIcon },
  { href: "/create", label: "Create post", Icon: CreatePostIcon },
  { href: "/posts", label: "Posts", Icon: PostsIcon },
  { href: "/calendar", label: "Calendar", Icon: CalendarIcon },
  { href: "/analytics", label: "Analytics", Icon: AnalyticsIcon },
  { href: "/accounts", label: "Accounts", Icon: AccountsIcon },
  { href: "/billing", label: "Billing & plans", Icon: BillingIcon },
  { href: "/profile", label: "Profile", Icon: ProfileIcon },
  { href: "/support", label: "Support", Icon: SupportIcon },
];

export default function Sidebar() {
  const pathname = usePathname();
  // Live profile + plan: edits on /profile and upgrades on
  // /billing show up here immediately (see lib/useProfile.ts).
  const profile = useProfile();
  const plan = planInfo(usePlan());
  // Admin is owner-only: shown ONLY when signed in with the
  // owner email. Members never see it. The old preview unlock
  // was removed; clear its flag from browsers that used it.
  const session = useSession();
  const showAdmin = session?.isOwner === true;
  useEffect(() => {
    clearLegacyOwnerUnlock();
  }, []);
  // Phone: sidebar is a slide-in drawer from the left.
  const [open, setOpen] = useState(false);
  useEffect(() => { setOpen(false); }, [pathname]);
  useEffect(() => {
    document.body.style.overflow = open ? "hidden" : "";
    return () => { document.body.style.overflow = ""; };
  }, [open]);

  return (
    <>
    {/* Phone top bar: logo + hamburger only. The menu itself
        slides in from the side (drawer below). */}
    <div className="sticky top-0 z-40 flex items-center justify-between border-b border-zinc-900/10 bg-white/95 px-4 py-3 backdrop-blur dark:border-white/10 dark:bg-zinc-950/95 md:hidden">
      <div className="flex items-center gap-2.5">
        <Image src="/postbeam-logo.jpg" alt="Postbeam logo" width={34} height={34} className="h-[34px] w-[34px] rounded-lg object-cover ring-1 ring-zinc-900/10 dark:ring-white/10" />
        <p className="font-semibold leading-tight text-zinc-900 dark:text-white">Postbeam</p>
      </div>
      <button type="button" onClick={() => setOpen(true)} aria-label="Open menu" className="rounded-xl border border-zinc-900/10 px-3 py-2 text-lg leading-none text-zinc-800 dark:border-white/15 dark:text-white">☰</button>
    </div>
    {open && (
      <button type="button" aria-label="Close menu" onClick={() => setOpen(false)} className="fixed inset-0 z-40 bg-black/50 md:hidden" />
    )}
    <aside className={`fixed inset-y-0 left-0 z-50 flex h-full w-72 max-w-[85vw] flex-col overflow-y-auto border-r border-zinc-900/10 bg-white shadow-2xl transition-transform duration-300 dark:border-white/10 dark:bg-zinc-950 ${open ? "translate-x-0" : "-translate-x-full"} md:sticky md:top-0 md:z-auto md:h-screen md:w-64 md:min-w-64 md:flex-none md:translate-x-0 md:shadow-none`}>
      <div className="flex items-center gap-3 px-5 py-5">
        <Image
          src="/postbeam-logo.jpg"
          alt="Postbeam logo"
          width={40}
          height={40}
          className="h-10 w-10 rounded-xl object-cover ring-1 ring-zinc-900/10 dark:ring-white/10"
        />
        <div className="flex-1">
          <p className="font-semibold leading-tight text-zinc-900 dark:text-white">Postbeam</p>
          <p className="text-xs text-zinc-500">Plan once. Post everywhere.</p>
        </div>
        <button type="button" onClick={() => setOpen(false)} aria-label="Close menu" className="rounded-xl border border-zinc-900/10 px-3 py-2 text-base leading-none text-zinc-800 dark:border-white/15 dark:text-white md:hidden">✕</button>
      </div>

      <nav className="flex flex-col gap-1 px-3 pb-2">
        {LINKS.map((link) => {
          const active =
            link.href === "/dashboard" ? pathname === "/dashboard" : pathname.startsWith(link.href);
          return (
            <Link
              key={link.href}
              href={link.href}
              title={link.label}
              className={`flex shrink-0 items-center gap-3 whitespace-nowrap rounded-xl px-3 py-2.5 text-sm font-medium transition ${
                active
                  ? "bg-violet-600/15 text-violet-700 dark:text-violet-200"
                  : "text-zinc-600 dark:text-zinc-400 hover:bg-zinc-900/5 dark:hover:bg-white/5 hover:text-zinc-900 dark:hover:text-white"
              }`}
            >
              <link.Icon className="h-5 w-5 shrink-0" />
              <span>{link.label}</span>
            </Link>
          );
        })}
      </nav>

      {/* Owner admin panel — OWNER ONLY. Hidden for everyone by
          default; rendered ONLY for the signed-in owner email.
          Members never see it. */}
      {showAdmin && (
      <div className="px-3 pt-1 md:mt-2">
        <Link
          href="/admin"
          title="Admin — owner panel"
          className={`flex shrink-0 items-center gap-3 whitespace-nowrap rounded-xl px-3 py-2.5 text-sm font-medium transition ${
            pathname.startsWith("/admin")
              ? "bg-violet-600/15 text-violet-700 dark:text-violet-200"
              : "text-zinc-600 dark:text-zinc-400 hover:bg-zinc-900/5 dark:hover:bg-white/5 hover:text-zinc-900 dark:hover:text-white"
          }`}
        >
          <AdminIcon className="h-5 w-5 shrink-0" />
          <span>Admin</span>
          <span className="rounded-full bg-amber-400/15 px-2 py-0.5 text-[11px] font-semibold text-amber-700 dark:text-amber-300">
            Owner only
          </span>
        </Link>
      </div>
      )}

      {/* Profile chip with TWO click targets:
            1. picture + name  → /profile (personal settings)
            2. plan pill       → /billing (choose a plan)
          Every new member starts with the red Postbeam P as
          their picture (Avatar.tsx) until they upload their own. */}
      <div className="mx-3 mb-5 mt-6 flex items-center gap-2 md:mt-auto md:pt-8">
        <Link
          href="/profile"
          title="Your profile"
          className="flex min-w-0 flex-1 items-center gap-3 rounded-2xl px-2 py-2 transition hover:bg-zinc-900/5 dark:hover:bg-white/5"
        >
          <Avatar src={profile.avatarDataUrl || session?.user?.picture} name={profile.name} size={42} />
          <span className="min-w-0">
            <span className="block truncate text-sm font-semibold text-zinc-900 dark:text-white">
              {profile.name}
            </span>
            <span className="block truncate text-xs text-zinc-500" title={session?.signedIn ? session.user?.email : undefined}>
              {session?.signedIn ? session.user?.email : "New member"}
            </span>
          </span>
        </Link>
        <ThemeToggle />
      </div>
      <div className="mx-5 -mt-3 mb-3">
        {session?.signedIn ? (
          <button
            type="button"
            onClick={() => void signOut()}
            className="text-xs font-medium text-zinc-500 underline-offset-4 transition hover:text-zinc-900 hover:underline dark:hover:text-white"
          >
            Sign out
          </button>
        ) : (
          <a
            href={GOOGLE_SIGN_IN_URL}
            className="text-xs font-semibold text-red-600 underline-offset-4 transition hover:underline dark:text-red-400"
          >
            Sign in with Google →
          </a>
        )}
      </div>
      <div className="mx-5 mb-5">
        <Link
          href="/billing"
          title="View plans"
          className="inline-flex items-center gap-1.5 rounded-full border border-red-600/40 bg-red-600/10 px-3 py-1 text-xs font-semibold text-red-700 transition duration-200 hover:scale-105 hover:border-red-500 hover:bg-red-600/20 hover:shadow-[0_0_0_4px_rgba(225,29,46,0.15),0_0_18px_rgba(225,29,46,0.35)] dark:text-red-300"
        >
          {plan.name} plan
          <span aria-hidden>↗</span>
        </Link>
      </div>

      {/* Shortcuts hint: clicking fires an event that the
          Shortcuts component (mounted in (app)/layout) hears. */}
      <button
        type="button"
        onClick={() => window.dispatchEvent(new Event(OPEN_SHORTCUTS_EVENT))}
        className="mx-5 mb-4 self-start rounded-lg px-2 py-1 text-xs text-zinc-500 transition hover:bg-zinc-900/5 hover:text-zinc-900 dark:hover:bg-white/5 dark:hover:text-white"
      >
        Press{" "}
        <kbd className="rounded border border-zinc-900/15 bg-zinc-900/[0.04] px-1.5 py-0.5 font-mono font-semibold text-zinc-700 dark:border-white/15 dark:bg-white/[0.06] dark:text-zinc-200">
          ?
        </kbd>{" "}
        for shortcuts
      </button>

      <div className="mx-5 mb-5 hidden rounded-2xl border border-zinc-900/10 dark:border-white/10 bg-zinc-900/[0.03] dark:bg-white/[0.03] p-4 md:block">
        <p className="text-xs font-medium text-zinc-700 dark:text-zinc-300">MVP note</p>
        <p className="mt-1 text-xs leading-relaxed text-zinc-500">
          Posts are saved in this browser for now. Real publishing to
          YouTube, TikTok, Instagram and Facebook comes in Phase 2
          (X and LinkedIn are coming soon),
          after each platform approves the developer app.
        </p>
      </div>
    </aside>
    </>
  );
}
