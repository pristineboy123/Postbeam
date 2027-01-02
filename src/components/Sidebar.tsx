"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import Avatar from "@/components/Avatar";
import ThemeToggle from "@/components/ThemeToggle";
import { OPEN_SHORTCUTS_EVENT } from "@/components/Shortcuts";
import { planInfo } from "@/lib/plan";
import { planHasFeature } from "@/lib/features";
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
  IntegrationsIcon,
  PostsIcon,
  ProfileIcon,
  ReferralIcon,
  SupportIcon,
  type IconProps,
} from "@/components/icons";
import { useEffect, useState, type ComponentType } from "react";

const LINKS: { href: string; label: string; Icon: ComponentType<IconProps> }[] = [
  { href: "/dashboard", label: "Dashboard", Icon: DashboardIcon },
  { href: "/create", label: "Create post", Icon: CreatePostIcon },
  { href: "/posts", label: "Posts", Icon: PostsIcon },
  { href: "/calendar", label: "Calendar", Icon: CalendarIcon },
  { href: "/analytics", label: "Analytics", Icon: AnalyticsIcon },
  { href: "/accounts", label: "Accounts", Icon: AccountsIcon },
  { href: "/integrations", label: "Integrations", Icon: IntegrationsIcon },
  { href: "/billing", label: "Billing & plans", Icon: BillingIcon },
  { href: "/referrals", label: "Referrals", Icon: ReferralIcon },
  { href: "/profile", label: "Profile", Icon: ProfileIcon },
  { href: "/support", label: "Support", Icon: SupportIcon },
];

export default function Sidebar() {
  const pathname = usePathname();
  const profile = useProfile();
  const planId = usePlan();
  const plan = planInfo(planId);
  const session = useSession();
  const showAdmin = session?.isOwner === true || session?.isAdmin === true;
  useEffect(() => {
    clearLegacyOwnerUnlock();
  }, []);
  const [open, setOpen] = useState(false);
  useEffect(() => { setOpen(false); }, [pathname]);
  useEffect(() => {
    document.body.style.overflow = open ? "hidden" : "";
    return () => { document.body.style.overflow = ""; };
  }, [open]);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  return (
    <>
    <div className="sticky top-0 z-40 flex items-center gap-3 border-b border-zinc-900/10 bg-white/95 px-4 py-3 backdrop-blur dark:border-white/10 dark:bg-zinc-950/95 md:hidden">
      <button type="button" onClick={() => setOpen(true)} aria-label="Open menu" aria-expanded={open} className="rounded-xl border border-zinc-900/10 px-3 py-2 text-lg leading-none text-zinc-800 dark:border-white/15 dark:text-white">☰</button>
      <Link href="/dashboard" aria-label="Postbeam — go to dashboard" title="Dashboard" className="flex min-w-0 items-center gap-2.5 rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-600/60">
        <Image src="/postbeam-logo.jpg" alt="" width={34} height={34} className="h-[34px] w-[34px] shrink-0 rounded-lg object-cover ring-1 ring-zinc-900/10 dark:ring-white/10" />
        <p className="truncate font-semibold leading-tight text-zinc-900 dark:text-white">Postbeam</p>
      </Link>
    </div>
    {open && (
      <button type="button" aria-label="Close menu" onClick={() => setOpen(false)} className="fixed inset-0 z-40 bg-black/50 md:hidden" />
    )}
    <aside className={`fixed inset-y-0 left-0 z-50 flex h-full w-72 max-w-[85vw] flex-col overflow-y-auto border-r border-zinc-900/10 bg-white shadow-2xl transition-transform duration-300 dark:border-white/10 dark:bg-zinc-950 ${open ? "translate-x-0" : "-translate-x-full"} md:sticky md:top-0 md:z-auto md:h-screen md:w-64 md:min-w-64 md:flex-none md:translate-x-0 md:shadow-none`}>
      <div className="flex items-center gap-3 px-5 py-5">
        <Link href="/dashboard" onClick={() => setOpen(false)} aria-label="Postbeam — go to dashboard" title="Dashboard" className="flex min-w-0 flex-1 items-center gap-3 rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-600/60">
          <Image
            src="/postbeam-logo.jpg"
            alt=""
            width={40}
            height={40}
            className="h-10 w-10 shrink-0 rounded-xl object-cover ring-1 ring-zinc-900/10 dark:ring-white/10"
          />
          <span className="min-w-0 flex-1">
            <span className="block font-semibold leading-tight text-zinc-900 dark:text-white">Postbeam</span>
            <span className="block text-xs text-zinc-500">Plan once. Post everywhere.</span>
          </span>
        </Link>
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
              <span>{link.label}{link.href === "/analytics" && !planHasFeature(planId, "analytics") ? " 🔒" : ""}</span>
            </Link>
          );
        })}
      </nav>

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
        <p className="text-xs font-medium text-zinc-700 dark:text-zinc-300">Postbeam</p>
        <p className="mt-1 text-xs leading-relaxed text-zinc-500">
          Post now or schedule to YouTube, TikTok and Facebook.
          Instagram publishing approvals are in progress and X is coming soon.
        </p>
      </div>
    </aside>
    </>
  );
}
