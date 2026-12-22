"use client";

/**
 * admin/page.tsx — the OWNER admin panel, at "/admin".
 *
 * This is Pristine's control room: members, revenue (MRR), plan
 * distribution, cancel reasons and support tickets in one place.
 *
 * OWNER ONLY: hidden for everyone — no sidebar link for
 * members, and anyone else who tries this address gets the
 * ordinary "page not found" screen, so nothing discloses
 * that an Admin panel exists.
 * The ONLY way in is signing in with Google as OWNER_EMAIL
 * (postbeamhq@gmail.com), checked server-side. There is no
 * preview unlock link; it was removed at the owner's direction.
 *
 * Real data only: every registered member from the Neon
 * database (via /api/admin/members, owner-only), this
 * browser's posts/tickets/cancel answer. Stripe is not
 * connected yet, so MRR sums real paid-plan prices and is
 * labelled as collected once Stripe lands. When DATABASE_URL
 * is absent the panel says database-not-connected instead of
 * crashing.
 */

import Link from "next/link";
import { notFound } from "next/navigation";
import { useEffect, useState } from "react";
import Avatar from "@/components/Avatar";
import { PageHeader } from "@/components/ui";
import {
  formatMoney,
  loadLastCancelReason,
  planInfo,
  PLANS,
  PLAN_CHANGED_EVENT,
  type CancelReasonRecord,
  type PlanId,
} from "@/lib/plan";
import { clearLegacyOwnerUnlock, OWNER_EMAIL } from "@/lib/owner";
import { useSession } from "@/lib/useSession";
import { closeTicket, loadTickets, reopenTicket, replyToTicket, TICKETS_CHANGED_EVENT, type SupportTicket } from "@/lib/support";
import { useBillingPeriod, usePlan } from "@/lib/usePlan";
import { usePosts } from "@/lib/usePosts";
import { useProfile } from "@/lib/useProfile";

/** One registered member row from /api/admin/members. */
interface AdminMember {
  id: string;
  email: string;
  name: string;
  avatarUrl: string | null;
  plan: string;
  status: string;
  createdAt: string;
  lastSeenAt: string | null;
}

interface MembersResponse {
  databaseConnected: boolean;
  databaseError?: boolean;
  totalMembers: number;
  planCounts: Record<string, number>;
  members: AdminMember[];
}

/** Cancel-survey categories; counts come only from real answers. */
const CANCEL_REASONS: string[] = [
  "Too expensive right now", "Not posting enough to need it",
  "Missing a platform I need", "Features I need aren't available yet",
  "Technical problems / bugs", "Found another tool",
  "Taking a break from creating", "My channel is paused/closed",
  "Billing/payment problem", "Other",
];


const cardClass =
  "rounded-2xl border border-zinc-900/10 dark:border-white/10 bg-zinc-900/[0.03] dark:bg-white/[0.03] p-5";

function RealBadge() {
  return (
    <span className="rounded-full border border-emerald-400/30 bg-emerald-400/10 px-2 py-0.5 text-[10px] font-semibold text-emerald-700 dark:text-emerald-300">
      Real local data
    </span>
  );
}

function OverviewCard({
  label,
  value,
  hint,
  badge,
}: {
  label: string;
  value: string;
  hint: string;
  badge: "real";
}) {
  return (
    <div className={cardClass}>
      <div className="flex items-center justify-between gap-2">
        <p className="text-sm text-zinc-600 dark:text-zinc-400">{label}</p>
        <RealBadge />
      </div>
      <p className="mt-1 text-3xl font-semibold text-zinc-900 dark:text-white">{value}</p>
      <p className="mt-1 text-xs leading-relaxed text-zinc-500">{hint}</p>
    </div>
  );
}

/** One horizontal CSS bar row (plan distribution / cancel reasons). */
function BarRow({
  label,
  count,
  max,
  detail,
  highlight,
}: {
  label: string;
  count: number;
  max: number;
  detail?: string;
  highlight?: boolean;
}) {
  const pct = max > 0 ? Math.max(2, Math.round((count / max) * 100)) : 0;
  return (
    <div>
      <div className="flex items-baseline justify-between gap-3 text-sm">
        <span className="min-w-0 truncate text-zinc-700 dark:text-zinc-300">
          {label}
          {highlight && (
            <span className="ml-2 rounded-full bg-emerald-400/15 px-2 py-0.5 text-[10px] font-semibold text-emerald-700 dark:text-emerald-300">
              includes your real answer
            </span>
          )}
        </span>
        <span className="shrink-0 font-semibold text-zinc-900 dark:text-white">
          {count}
          {detail && <span className="ml-1.5 text-xs font-normal text-zinc-500">{detail}</span>}
        </span>
      </div>
      <div
        className="mt-1.5 h-2.5 overflow-hidden rounded-full bg-zinc-900/[0.06] dark:bg-white/[0.06]"
        role="img"
        aria-label={`${label}: ${count}`}
      >
        <div
          className={`h-full rounded-full ${highlight ? "bg-emerald-500" : "bg-red-600"}`}
          style={{ width: `${pct}%` }}
        />
      </div>
    </div>
  );
}

export default function AdminPage() {
  const posts = usePosts();
  const profile = useProfile();
  const planId = usePlan();
  const billingPeriod = useBillingPeriod();
  const session = useSession();
  const isOwner = session?.isOwner === true;
  const checking = session === null;
  const [tickets, setTickets] = useState<SupportTicket[]>([]);
  const [selectedMember, setSelectedMember] = useState<{
    name: string; username: string; email: string; plan: string;
    joined: string; status: string; avatarUrl?: string | null;
  } | null>(null);
  const [openTicketId, setOpenTicketId] = useState<string | null>(null);
  const [replyDraft, setReplyDraft] = useState("");
  const [memberSearch, setMemberSearch] = useState("");
  const [showAllMembers, setShowAllMembers] = useState(false);
  const [lastCancel, setLastCancel] = useState<CancelReasonRecord | null>(null);
  const [membersData, setMembersData] = useState<MembersResponse | null>(null);

  // Real registered members from the Neon database.
  useEffect(() => {
    if (!isOwner) return;
    let cancelled = false;
    fetch("/api/admin/members", { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: MembersResponse | null) => {
        if (!cancelled && data) setMembersData(data);
      })
      .catch(() => { /* banner explains database state */ });
    return () => { cancelled = true; };
  }, [isOwner]);

  // The old preview unlock is retired — clear its flag so it
  // can never show Admin again on this browser.
  useEffect(() => {
    clearLegacyOwnerUnlock();
  }, []);

  useEffect(() => {
    const refreshTickets = () => setTickets(loadTickets());
    const refreshCancel = () => setLastCancel(loadLastCancelReason());
    refreshTickets();
    refreshCancel();
    window.addEventListener(TICKETS_CHANGED_EVENT, refreshTickets);
    window.addEventListener(PLAN_CHANGED_EVENT, refreshCancel);
    window.addEventListener("storage", refreshTickets);
    window.addEventListener("storage", refreshCancel);
    return () => {
      window.removeEventListener(TICKETS_CHANGED_EVENT, refreshTickets);
      window.removeEventListener(PLAN_CHANGED_EVENT, refreshCancel);
      window.removeEventListener("storage", refreshTickets);
      window.removeEventListener("storage", refreshCancel);
    };
  }, []);

  // Non-disclosure: anyone who is not the signed-in owner gets
  // the ordinary "page not found" screen — nothing on it says
  // an Admin panel exists, and no owner email is shown. While
  // the session is still loading, show a plain blank state.
  if (checking) {
    return <div aria-hidden className="min-h-[40vh]" />;
  }
  if (!isOwner) {
    notFound();
  }

  const databaseConnected = membersData?.databaseConnected === true;
  const dbMembers = membersData?.members ?? [];
  const ownerEmail = (session?.user?.email ?? OWNER_EMAIL).toLowerCase();
  // Owner row deduped: if the database already has the owner,
  // that real row is the owner row; otherwise show the local
  // owner row so the panel is never empty for Pristine.
  const ownerInDb = dbMembers.some(
    (m) => m.email.toLowerCase() === ownerEmail,
  );
  const planCounts: Record<PlanId, number> = {
    free: 0, basic: 0, creator: 0, professional: 0,
  };
  for (const m of dbMembers) {
    if (m.plan in planCounts) planCounts[m.plan as PlanId] += 1;
  }
  if (!ownerInDb) planCounts.professional += 1;
  const totalMembers = dbMembers.length + (ownerInDb ? 0 : 1);
  // Members list: search by username/email/name, show 10 max
  // until "See all" (top right) expands the full list.
  const memberQuery = memberSearch.trim().toLowerCase().replace(/^@/, "");
  const matchesMember = (name: string, username: string, email: string) =>
    !memberQuery ||
    name.toLowerCase().includes(memberQuery) ||
    username.toLowerCase().includes(memberQuery) ||
    email.toLowerCase().includes(memberQuery);
  const usernameOf = (email: string) =>
    email.split("@")[0].replace(/[^a-zA-Z0-9_]/g, "").toLowerCase();
  const ownerName = profile.name || session?.user?.name || "Pristine";
  const ownerUsername = profile.username || "pristine";
  const ownerMatches =
    !ownerInDb && matchesMember(ownerName, ownerUsername, ownerEmail);
  const matchingDbMembers = dbMembers.filter((m) =>
    matchesMember(m.name || m.email, usernameOf(m.email), m.email),
  );
  const totalMatching = matchingDbMembers.length + (ownerMatches ? 1 : 0);
  const visibleDbMembers = showAllMembers
    ? matchingDbMembers
    : matchingDbMembers.slice(0, ownerMatches ? 9 : 10);
  const showingCount = visibleDbMembers.length + (ownerMatches ? 1 : 0);
  // MRR: sum of real paid-plan prices (owner excluded — he
  // pays nothing). Collected revenue starts with Stripe.
  const mrr = dbMembers
    .filter((m) => m.email.toLowerCase() !== ownerEmail)
    .reduce(
      (sum, m) =>
        sum + (PLANS.find((plan) => plan.id === m.plan)?.pricePerMonth ?? 0),
      0,
    );
  const scheduled = posts.filter((p) => p.status === "scheduled").length;
  const posted = posts.filter((p) => p.status === "posted").length;
  const drafts = posts.filter((p) => p.status === "draft").length;
  const openTickets = tickets.filter((t) => t.status === "Open").length;

  // Cancel reasons: real stored answers only.
  const cancelRows = CANCEL_REASONS.map((reason) => ({
    reason,
    count: lastCancel?.reason === reason ? 1 : 0,
    highlight: lastCancel?.reason === reason,
  })).filter((row) => row.count > 0);
  const cancelMax = Math.max(...cancelRows.map((r) => r.count), 1);
  const planMax = Math.max(...Object.values(planCounts), 1);

  return (
    <div id="overview" className="scroll-mt-24">
      <PageHeader
        title="Control room"
        subtitle="Members, revenue, cancel reasons and support — in your standalone Admin Console, separate from the member app."
      />

      {/* Honest preview banner */}
      <div className="mb-6 rounded-2xl border border-amber-400/30 bg-amber-400/[0.08] p-4 text-sm leading-relaxed text-amber-800 dark:text-amber-200">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <p className="min-w-0 flex-1">
            <strong className="font-semibold">Owner only.</strong> This panel is
            hidden from every member — you are seeing it because you
            signed in as the owner ({OWNER_EMAIL}). Numbers below are
            real: {databaseConnected
              ? "every registered member from the database is listed below. Stripe is not connected yet, so MRR shows paid-plan value, collected once Stripe lands."
              : membersData
                ? "the member database is not connected yet (DATABASE_URL missing on Vercel), so only your owner row shows. Connect Neon and every registration appears here."
                : "loading registered members from the database…"}
          </p>
        </div>
        <p className="mt-2 text-xs leading-relaxed opacity-80">
          Signing out hides Admin again. No other account can open it.
        </p>
      </div>

      {/* Overview cards */}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        <OverviewCard
          label="Members"
          value={String(totalMembers)}
          hint={databaseConnected ? "Every Google registration, from the database." : "Database not connected yet — showing you, the owner."}
          badge="real"
        />
        <OverviewCard
          label="Monthly recurring revenue (MRR)"
          value={formatMoney(mrr)}
          hint="Paid-plan value of real members. Collected revenue starts when Stripe connects."
          badge="real"
        />
        <OverviewCard
          label="Posts scheduled"
          value={String(scheduled)}
          hint={`In this browser's queue right now · ${drafts} draft${drafts === 1 ? "" : "s"} saved.`}
          badge="real"
        />
        <OverviewCard
          label="Posts posted"
          value={String(posted)}
          hint="Marked posted in this browser."
          badge="real"
        />
        <OverviewCard
          label="Referral rewards earned"
          value="0"
          hint="Tracking activates with real accounts + payments (Creator friend → free Basic month, Professional friend → free Creator month, once per friend)."
          badge="real"
        />
        <OverviewCard
          label="Open support tickets"
          value={String(openTickets)}
          hint={`${tickets.length} ticket${tickets.length === 1 ? "" : "s"} saved in this browser. A real support inbox connects later.`}
          badge="real"
        />
      </div>

      <div className="mt-6 grid gap-4 lg:grid-cols-2">
        {/* Plan distribution */}
        <section className={cardClass} aria-label="Plan distribution">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-semibold text-zinc-900 dark:text-white">Plan distribution</h2>
            <RealBadge />
          </div>
          <p className="mt-1 text-xs text-zinc-500">
            Real members per plan. Owner has Professional access; collected MRR starts with Stripe.
          </p>
          <div className="mt-4 space-y-4">
            {PLANS.map((plan) => (
              <BarRow
                key={plan.id}
                label={`${plan.name} plan`}
                count={planCounts[plan.id]}
                max={planMax}
                detail={plan.pricePerMonth > 0 ? `${formatMoney(planCounts[plan.id] * plan.pricePerMonth)}/mo` : "free"}
              />
            ))}
          </div>
        </section>

        {/* Cancel reasons */}
        <section className={cardClass} aria-label="Cancel reasons">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-semibold text-zinc-900 dark:text-white">
              Why members cancel
            </h2>
            <RealBadge />
          </div>
          <p className="mt-1 text-xs text-zinc-500">
            From the cancel survey on Billing — real answers only.
            {lastCancel ? "" : " No cancellations recorded yet."}
          </p>
          <div className="mt-4 space-y-3.5">
            {cancelRows.map((row) => (
              <BarRow
                key={row.reason}
                label={row.reason}
                count={row.count}
                max={cancelMax}
                highlight={row.highlight}
              />
            ))}
          </div>
          {lastCancel && (
            <p className="mt-4 text-xs leading-relaxed text-zinc-500">
              Your last real answer: “{lastCancel.reason}”
              {lastCancel.detail ? ` — ${lastCancel.detail}` : ""} (
              {planInfo(lastCancel.plan).name} plan,{" "}
              {new Date(lastCancel.at).toLocaleDateString(undefined, {
                day: "numeric",
                month: "short",
                year: "numeric",
              })}
              ).
            </p>
          )}
        </section>
      </div>

      {/* Members table */}
      <section id="members" className={`${cardClass} mt-6 scroll-mt-24`} aria-label="Members">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-semibold text-zinc-900 dark:text-white">Members</h2>
          <span className="flex items-center gap-2">
            <RealBadge />
            <button
              type="button"
              onClick={() => setShowAllMembers((v) => !v)}
              aria-expanded={showAllMembers}
              className="rounded-full border border-red-500/40 bg-red-500/10 px-3.5 py-1.5 text-xs font-semibold text-red-700 transition hover:bg-red-500/20 dark:text-red-300"
            >
              {showAllMembers ? "See less" : "See all"}
            </button>
          </span>
        </div>
        <p className="mt-1 text-xs text-zinc-500">
          Click any member to see their username and email. Showing{" "}
          {showingCount} of {totalMatching}
          {memberQuery ? " matching" : ""} members
          {showAllMembers ? "" : " (10 max — See all shows everyone)"}.
        </p>
        <label className="relative mt-3 block max-w-md">
          <span className="sr-only">Search members by username or email</span>
          <span aria-hidden className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-sm text-zinc-500">🔍</span>
          <input
            type="search"
            value={memberSearch}
            onChange={(e) => setMemberSearch(e.target.value)}
            placeholder="Search by username or email…"
            className="w-full rounded-xl border border-zinc-900/15 bg-transparent py-2.5 pl-10 pr-3.5 text-sm text-zinc-900 outline-none transition placeholder:text-zinc-500 focus:border-red-500 dark:border-white/15 dark:text-white"
          />
        </label>
        <div className="mt-4 overflow-x-auto">
          <table className="w-full min-w-[560px] text-left text-sm">
            <thead>
              <tr className="border-b border-zinc-900/10 text-xs uppercase tracking-wide text-zinc-500 dark:border-white/10">
                <th className="py-2 pr-4 font-semibold">Member</th>
                <th className="py-2 pr-4 font-semibold">Plan</th>
                <th className="py-2 pr-4 font-semibold">Joined</th>
                <th className="py-2 font-semibold">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-900/[0.06] dark:divide-white/[0.06]">
              {/* Current user — real local row */}
              {ownerMatches && (
              <tr
                className="cursor-pointer bg-emerald-400/[0.06] transition hover:bg-emerald-400/[0.1]"
                onClick={() =>
                  setSelectedMember({
                    name: ownerName,
                    username: ownerUsername,
                    email: session?.user?.email ?? OWNER_EMAIL,
                    plan: planInfo(planId).name,
                    joined: "This browser",
                    status: "Active · owner",
                  })
                }
              >
                <td className="py-3 pr-4">
                  <span className="flex items-center gap-3">
                    <Avatar src={profile.avatarDataUrl} name={ownerName} size={32} />
                    <span className="min-w-0">
                      <span className="block truncate font-medium text-zinc-900 dark:text-white">
                        {ownerName}{" "}
                        <span className="text-xs font-semibold text-emerald-700 dark:text-emerald-300">
                          (you · owner)
                        </span>
                      </span>
                      <span className="block truncate text-xs text-zinc-500">
                        @{ownerUsername}
                        {session?.user?.email ? ` · ${session.user.email}` : profile.email ? ` · ${profile.email}` : ""}
                      </span>
                    </span>
                  </span>
                </td>
                <td className="py-3 pr-4 text-zinc-700 dark:text-zinc-300">
                  {planInfo(planId).name}
                  {planId !== "free" && (
                    <span className="text-xs text-zinc-500"> · {billingPeriod}</span>
                  )}
                </td>
                <td className="py-3 pr-4 text-zinc-700 dark:text-zinc-300">This browser</td>
                <td className="py-3">
                  <span className="rounded-full border border-emerald-400/30 bg-emerald-400/10 px-2.5 py-1 text-xs font-medium text-emerald-700 dark:text-emerald-300">
                    Active
                  </span>
                </td>
              </tr>
              )}
              {/* Registered members from the database */}
              {visibleDbMembers.map((member) => {
                const isOwnerRow =
                  member.email.toLowerCase() === ownerEmail;
                const username = isOwnerRow
                  ? ownerUsername
                  : usernameOf(member.email);
                const displayName = member.name || username;
                const joined = member.createdAt
                  ? new Date(member.createdAt).toLocaleDateString(undefined, {
                      day: "numeric", month: "short", year: "numeric",
                    })
                  : "—";
                const planName =
                  PLANS.find((plan) => plan.id === member.plan)?.name ??
                  member.plan;
                return (
                  <tr
                    key={member.id}
                    className={`cursor-pointer transition hover:bg-zinc-900/[0.04] dark:hover:bg-white/[0.04] ${isOwnerRow ? "bg-emerald-400/[0.06]" : ""}`}
                    onClick={() =>
                      setSelectedMember({
                        name: displayName,
                        username,
                        email: member.email,
                        plan: planName,
                        joined,
                        status: isOwnerRow
                          ? `${member.status} · owner`
                          : member.status,
                        avatarUrl: member.avatarUrl,
                      })
                    }
                  >
                    <td className="py-3 pr-4">
                      <span className="flex items-center gap-3">
                        <Avatar src={member.avatarUrl} name={displayName} size={32} />
                        <span className="min-w-0">
                          <span className="block truncate font-medium text-zinc-900 dark:text-white">
                            {displayName}{" "}
                            {isOwnerRow && (
                              <span className="text-xs font-semibold text-emerald-700 dark:text-emerald-300">
                                (you · owner)
                              </span>
                            )}
                          </span>
                          <span className="block truncate text-xs text-zinc-500">
                            @{username} · {member.email}
                          </span>
                        </span>
                      </span>
                    </td>
                    <td className="py-3 pr-4 text-zinc-700 dark:text-zinc-300">
                      {planName}
                    </td>
                    <td className="py-3 pr-4 text-zinc-700 dark:text-zinc-300">
                      {joined}
                    </td>
                    <td className="py-3">
                      <span className="rounded-full border border-emerald-400/30 bg-emerald-400/10 px-2.5 py-1 text-xs font-medium text-emerald-700 dark:text-emerald-300">
                        {member.status}
                      </span>
                    </td>
                  </tr>
                );
              })}
              {totalMatching === 0 && (
                <tr>
                  <td colSpan={4} className="py-8 text-center text-sm text-zinc-500">
                    No member matches “{memberSearch.trim()}”. Try another
                    username or email.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
        {selectedMember && (
          <div className="mt-4 rounded-2xl border border-red-500/25 bg-red-500/[0.05] p-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <Avatar src={selectedMember.avatarUrl || profile.avatarDataUrl} name={selectedMember.name} size={44} />
                <div>
                  <p className="font-semibold text-zinc-900 dark:text-white">
                    {selectedMember.name}
                  </p>
                  <p className="text-sm text-zinc-600 dark:text-zinc-400">@{selectedMember.username}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSelectedMember(null)}
                className="rounded-lg border border-zinc-900/15 px-3 py-1.5 text-xs font-medium text-zinc-700 transition hover:bg-zinc-900/5 dark:border-white/15 dark:text-zinc-300 dark:hover:bg-white/5"
              >
                Close
              </button>
            </div>
            <dl className="mt-4 grid gap-3 text-sm sm:grid-cols-2">
              <div>
                <dt className="text-xs font-semibold uppercase tracking-wide text-zinc-500">Email</dt>
                <dd className="mt-0.5 break-all font-medium text-zinc-900 dark:text-white">{selectedMember.email}</dd>
              </div>
              <div>
                <dt className="text-xs font-semibold uppercase tracking-wide text-zinc-500">Username</dt>
                <dd className="mt-0.5 font-medium text-zinc-900 dark:text-white">@{selectedMember.username}</dd>
              </div>
              <div>
                <dt className="text-xs font-semibold uppercase tracking-wide text-zinc-500">Plan</dt>
                <dd className="mt-0.5 text-zinc-800 dark:text-zinc-200">{selectedMember.plan}</dd>
              </div>
              <div>
                <dt className="text-xs font-semibold uppercase tracking-wide text-zinc-500">Joined · Status</dt>
                <dd className="mt-0.5 text-zinc-800 dark:text-zinc-200">{selectedMember.joined} · {selectedMember.status}</dd>
              </div>
            </dl>
          </div>
        )}
      </section>

      {/* Recent support tickets — real local data */}
      <section id="tickets" className={`${cardClass} mt-6 scroll-mt-24`} aria-label="Recent support tickets">
        <div className="flex items-center justify-between gap-2">
          <h2 className="font-semibold text-zinc-900 dark:text-white">
            Support tickets — click one to reply
          </h2>
          <RealBadge />
        </div>
        {tickets.length === 0 ? (
          <p className="mt-3 text-sm leading-relaxed text-zinc-600 dark:text-zinc-400">
            No tickets saved in this browser yet. When a member writes in from{" "}
            <Link href="/support" className="font-medium text-red-600 underline underline-offset-4 dark:text-red-400">
              Support
            </Link>
            , it appears here. (A real support inbox connects later — tickets
            currently live in this browser only.)
          </p>
        ) : (
          <ul className="mt-4 divide-y divide-zinc-900/[0.06] dark:divide-white/[0.06]">
            {tickets.map((ticket) => {
              const open = openTicketId === ticket.id;
              return (
                <li key={ticket.id} className="py-3">
                  <button
                    type="button"
                    onClick={() => { setOpenTicketId(open ? null : ticket.id); setReplyDraft(""); }}
                    aria-expanded={open}
                    className="flex w-full flex-wrap items-center gap-x-3 gap-y-1 text-left"
                  >
                    <span className="font-mono text-xs font-semibold text-zinc-500">{ticket.id}</span>
                    <span className="min-w-0 flex-1 truncate text-sm font-medium text-zinc-900 dark:text-white">
                      {ticket.subject}
                    </span>
                    <span className="text-xs text-zinc-500">{ticket.category}</span>
                    <span
                      className={`rounded-full border px-2.5 py-1 text-xs font-medium ${
                        ticket.status === "Open"
                          ? "border-amber-400/30 bg-amber-400/10 text-amber-700 dark:text-amber-300"
                          : ticket.status === "Answered"
                            ? "border-sky-400/30 bg-sky-400/10 text-sky-700 dark:text-sky-300"
                            : "border-zinc-400/30 bg-zinc-400/10 text-zinc-600 dark:text-zinc-400"
                      }`}
                    >
                      {ticket.status}
                    </span>
                    <span className="text-xs text-zinc-500">
                      {new Date(ticket.createdAt).toLocaleDateString(undefined, {
                        day: "numeric",
                        month: "short",
                      })}
                    </span>
                    <span aria-hidden className="text-xs text-zinc-500">{open ? "▲" : "▼"}</span>
                  </button>

                  {open && (
                    <div className="mt-3 space-y-3">
                      <p className="text-xs text-zinc-500">
                        From <span className="font-medium text-zinc-800 dark:text-zinc-200">{ticket.email}</span>
                      </p>
                      <p className="whitespace-pre-line rounded-xl bg-zinc-900/[0.03] p-4 text-sm leading-relaxed text-zinc-700 dark:bg-white/[0.04] dark:text-zinc-300">
                        {ticket.message}
                      </p>
                      {(ticket.replies ?? []).map((reply, i) => (
                        <div key={i} className="rounded-xl border border-red-500/25 bg-red-500/[0.06] p-4">
                          <p className="text-xs font-semibold text-red-700 dark:text-red-300">
                            You (Postbeam Support) · {new Date(reply.at).toLocaleString()}
                          </p>
                          <p className="mt-1 whitespace-pre-line text-sm leading-relaxed text-zinc-800 dark:text-zinc-200">
                            {reply.body}
                          </p>
                        </div>
                      ))}
                      <label className="block">
                        <span className="text-xs font-semibold uppercase tracking-wide text-zinc-500">
                          Reply to this member
                        </span>
                        <textarea
                          value={replyDraft}
                          onChange={(e) => setReplyDraft(e.target.value)}
                          rows={3}
                          placeholder="Write your reply… the member sees it under My tickets on Support."
                          className="mt-1.5 w-full rounded-xl border border-zinc-900/15 bg-transparent px-3.5 py-2.5 text-sm text-zinc-900 outline-none transition focus:border-red-500 dark:border-white/15 dark:text-white"
                        />
                      </label>
                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          disabled={!replyDraft.trim()}
                          onClick={() => { replyToTicket(ticket.id, replyDraft); setReplyDraft(""); }}
                          className="rounded-xl bg-red-600 px-4 py-2 text-sm font-semibold text-white transition hover:bg-red-500 disabled:cursor-not-allowed disabled:opacity-40"
                        >
                          Send reply
                        </button>
                        {ticket.status !== "Closed" ? (
                          <button
                            type="button"
                            onClick={() => closeTicket(ticket.id)}
                            className="rounded-xl border border-zinc-900/15 px-4 py-2 text-sm font-medium text-zinc-700 transition hover:bg-zinc-900/5 dark:border-white/15 dark:text-zinc-300 dark:hover:bg-white/5"
                          >
                            Close ticket
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => reopenTicket(ticket.id)}
                            className="rounded-xl border border-zinc-900/15 px-4 py-2 text-sm font-medium text-zinc-700 transition hover:bg-zinc-900/5 dark:border-white/15 dark:text-zinc-300 dark:hover:bg-white/5"
                          >
                            Reopen ticket
                          </button>
                        )}
                      </div>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}
