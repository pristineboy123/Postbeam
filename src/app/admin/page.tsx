"use client";

import Link from "next/link";
import { notFound } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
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
import { SUPPORT_POLL_MS } from "@/lib/polling";
import { useSession } from "@/lib/useSession";
import { fetchSupportTickets, postSupportTicketAction, type SupportTicket, type SupportTicketCounts } from "@/lib/support";
import { useBillingPeriod, usePlan } from "@/lib/usePlan";
import { usePosts } from "@/lib/usePosts";
import { useProfile } from "@/lib/useProfile";
import { GRANT_DURATION_PRESETS, grantCountdown, grantIsActive } from "@/lib/planGrant";
import { PLAN_RANK } from "@/lib/features";
import { memberPlanDateLabel, subscriptionIsCancelled } from "@/lib/subscriptionDates";

interface AdminMember {
  id: string;
  email: string;
  name: string;
  avatarUrl: string | null;
  plan: string;
  status: string;
  role: "member" | "admin";
  blocked: boolean;
  blockReason: string | null;
  credits: number;
  xCredits: number;
  paidPlan?: string;
  rewardPlan?: string | null;
  rewardUntil?: string | null;
  grantedPlan?: string | null;
  grantUntil?: string | null;
  grantGrantedAt?: string | null;
  grantGrantedBy?: string | null;
  planSource?: string;
  billingProvider?: string | null;
  planUntil?: string | null;
  billingPeriod?: string;
  subscriptionStatus?: string | null;
  subscriptionStartedAt?: string | null;
  currentPeriodStart?: string | null;
  currentPeriodEnd?: string | null;
  cancelAtPeriodEnd?: boolean;
  subscriptionCancelledAt?: string | null;
  connectionsResetAt: string | null;
  createdAt: string;
  lastSeenAt: string | null;
}

interface MembersResponse {
  databaseConnected: boolean;
  viewerIsOwner?: boolean;
  databaseError?: string | null;
  checkedAt?: string;
  totalMembers: number;
  planCounts: Record<string, number>;
  billing?: { mrr: number; activeSubscriptions: number; collectedSandbox: number; collectedLive: number; paymentsCount: number;
    source?: string; environment?: string | null; balanceTotalUsd?: number | null;
    balances?: Array<{ currency: string; available: number; pending: number; reserve: number }> };
  members: AdminMember[];
  deletionFeedback?: {
    total: number;
    counts: Array<{ reason: string; count: number }>;
    recent: Array<{ email: string; reason: string; detail: string; createdAt: string }>;
  };
}

interface AdminReferralFriend {
  inviteeEmail: string;
  inviteeName: string;
  inviteeAvatarUrl: string | null;
  friendPlan: string | null;
  currentPlan: string;
  rewardPlan: string | null;
  status: string;
  createdAt: string;
}

interface AdminReferralInviter {
  inviterId: string;
  inviterName: string;
  inviterEmail: string;
  inviterAvatarUrl: string | null;
  invitedCount: number;
  friends: AdminReferralFriend[];
  earnedCount: number;
  rewardPlan: string | null;
  rewardUntil: string | null;
  currentPlan: string;
  paidPlan: string;
}

const CANCEL_REASONS: string[] = [
  "Too expensive right now", "Not posting enough to need it",
  "Missing a platform I need", "Features I need aren't available yet",
  "Technical problems / bugs", "Found another tool",
  "Taking a break from creating", "My channel is paused/closed",
  "Billing/payment problem", "Other",
];

const cardClass =
  "rounded-2xl border border-zinc-900/10 dark:border-white/10 bg-zinc-900/[0.03] dark:bg-white/[0.03] p-5";

function adminDate(iso: string | null | undefined): string {
  if (!iso) return "—";
  const date = new Date(iso);
  return Number.isFinite(date.getTime())
    ? date.toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" })
    : "—";
}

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

function formatBytes(bytes: number): string {
  if (bytes >= 1024 ** 3) return `${(bytes / 1024 ** 3).toFixed(2)} GB`;
  if (bytes >= 1024 ** 2) return `${(bytes / 1024 ** 2).toFixed(1)} MB`;
  return `${Math.round(bytes / 1024)} KB`;
}

interface StorageUsage {
  provider: "r2" | "blob";
  r2Configured: boolean;
  objectCount: number;
  totalBytes: number;
  referencedCount: number;
  orphanBytes: number;
  freeLimitBytes: number;
  providerErrors?: string[];
  lastCleanup?: { at: string; result: string } | null;
}

/** Owner-only video storage usage + orphan cleanup (never referenced files). */
function StorageCard() {
  const [usage, setUsage] = useState<StorageUsage | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const load = useCallback(async () => {
    const res = await fetch("/api/admin/storage", { cache: "no-store" }).catch(() => null);
    if (res?.ok) setUsage((await res.json()) as StorageUsage);
  }, []);
  useEffect(() => { void load(); }, [load]);
  const cleanup = async (dryRun: boolean) => {
    setBusy(true);
    setMsg(null);
    try {
      const res = await fetch("/api/admin/storage", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ dryRun }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        removed?: number; orphanRemoved?: number; terminalRemoved?: number; freedBytes?: number; error?: string;
      };
      if (!res.ok) throw new Error(data.error ?? "Cleanup failed.");
      setMsg(dryRun
        ? `${data.orphanRemoved ?? 0} orphaned file(s), ${formatBytes(data.freedBytes ?? 0)} can be freed. Scheduled, retrying and manual-share videos are never touched.`
        : `Freed ${formatBytes(data.freedBytes ?? 0)} from ${data.orphanRemoved ?? 0} orphaned file(s) and removed ${data.terminalRemoved ?? 0} finished-post file(s).`);
      await load();
    } catch (e) {
      setMsg(e instanceof Error ? e.message : "Cleanup failed.");
    } finally {
      setBusy(false);
    }
  };
  const pct = usage ? Math.min(100, Math.round((usage.totalBytes / usage.freeLimitBytes) * 100)) : 0;
  return (
    <section className={`${cardClass} mt-6`} aria-label="Video storage">
      <div className="flex items-center justify-between gap-2">
        <h2 className="font-semibold text-zinc-900 dark:text-white">Video storage</h2>
        <RealBadge />
      </div>
      {usage ? (
        <>
          <p className="mt-1 text-xs leading-relaxed text-zinc-500">
            {usage.provider === "r2"
              ? "Cloudflare R2 (free 10 GB)"
              : "Vercel Blob (free 1 GB) — add the R2 keys in Vercel to switch new uploads to Cloudflare R2 free 10 GB"}
            {" · "}{formatBytes(usage.totalBytes)} of {formatBytes(usage.freeLimitBytes)} ({pct}%)
            {" · "}{usage.objectCount} file(s), {usage.referencedCount} in use by posts
            {" · "}{formatBytes(usage.orphanBytes)} orphaned
          </p>
          <div className="mt-3 h-2.5 overflow-hidden rounded-full bg-zinc-900/[0.06] dark:bg-white/[0.06]">
            <div className={`h-full rounded-full ${pct >= 90 ? "bg-red-600" : "bg-emerald-500"}`} style={{ width: `${Math.max(2, pct)}%` }} />
          </div>
          <p className="mt-2 text-xs leading-relaxed text-zinc-500">
            Auto-delete is on: the large video is deleted as soon as a post finishes; the post record and small cover thumbnail stay in Posts/Calendar/Dashboard
            (posted, or finally failed after retries) and Post-now staging is deleted right
            after posting. Files are kept only while a post is scheduled, publishing,
            retrying, or waiting as a Facebook manual-share package (until shared,
            dismissed or 30-day expiry). An automatic sweep every 6 hours also removes
            abandoned uploads older than 24 hours from R2 and legacy Blob.
            {usage.lastCleanup
              ? ` Last automatic cleanup: ${new Date(usage.lastCleanup.at).toLocaleString()}.`
              : " No automatic cleanup has run yet."}
            {usage.providerErrors?.length ? ` Storage warning: ${usage.providerErrors.join(" ")}` : ""}
          </p>
          <div className="mt-4 flex flex-wrap gap-2">
            <button type="button" disabled={busy} onClick={() => void cleanup(true)}
              className="rounded-full border border-zinc-900/15 dark:border-white/15 px-4 py-2 text-sm font-semibold disabled:opacity-50">
              Check orphaned files
            </button>
            <button type="button" disabled={busy} onClick={() => void cleanup(false)}
              className="rounded-full bg-red-600 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">
              Delete orphaned files
            </button>
          </div>
        </>
      ) : (
        <p className="mt-1 text-xs text-zinc-500">Loading storage usage…</p>
      )}
      {msg && <p className="mt-3 text-xs leading-relaxed text-zinc-500">{msg}</p>}
    </section>
  );
}

interface PartnerKeyInfo {
  id: string; name: string; keyPrefix: string; scopes: string[];
  redirectUris: string[]; rateLimitPerMin: number;
  revokedAt: string | null; lastUsedAt: string | null; createdAt: string;
}

/** Owner-only partner API keys (CutX). Key shown once; only hash stored. */
function PartnersCard() {
  const [partners, setPartners] = useState<PartnerKeyInfo[]>([]);
  const [name, setName] = useState("CutX");
  const [redirectUri, setRedirectUri] = useState("");
  const [newKey, setNewKey] = useState("");
  const [msg, setMsg] = useState("");
  const load = useCallback(async () => {
    const res = await fetch("/api/admin/partners", { cache: "no-store" }).catch(() => null);
    if (res?.ok) setPartners(((await res.json()) as { partners: PartnerKeyInfo[] }).partners);
  }, []);
  useEffect(() => { void load(); }, [load]);
  async function create() {
    setMsg(""); setNewKey("");
    const res = await fetch("/api/admin/partners", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name, redirectUris: redirectUri.trim() ? [redirectUri.trim()] : [] }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) { setMsg(data.error ?? "Could not create key."); return; }
    setNewKey(data.key);
    setMsg(`Partner ID for connect links: ${data.partner.id} — copy the key now, it is shown once. Give it to the CutX server only, never in browser code or chat screenshots.`);
    await load();
  }
  async function revoke(id: string) {
    await fetch("/api/admin/partners", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "revoke", id }),
    }).catch(() => null);
    await load();
  }
  return (
    <section className={`${cardClass} mt-6`} aria-label="Partner API keys">
      <div className="flex items-center justify-between gap-2">
        <h2 className="font-semibold text-zinc-900 dark:text-white">Partner API keys (CutX)</h2>
        <RealBadge />
      </div>
      <p className="mt-1 text-xs leading-relaxed text-zinc-500">
        Create a key for CutX, add its https redirect address, then CutX users approve
        connection on Postbeam and publish from the editor. Docs: /developers
      </p>
      <div className="mt-3 grid gap-2 sm:grid-cols-2">
        <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Partner name"
          className="rounded-xl border border-zinc-900/15 bg-transparent px-3 py-2 text-sm dark:border-white/15" />
        <input value={redirectUri} onChange={(e) => setRedirectUri(e.target.value)}
          placeholder="https://cutx.example/postbeam/callback"
          className="rounded-xl border border-zinc-900/15 bg-transparent px-3 py-2 text-sm dark:border-white/15" />
      </div>
      <button type="button" onClick={() => void create()}
        className="mt-3 rounded-full bg-red-600 px-4 py-2 text-sm font-semibold text-white">
        Create partner key
      </button>
      {newKey && (
        <p className="mt-3 break-all rounded-xl bg-zinc-900/[0.04] p-3 font-mono text-xs dark:bg-white/[0.06]">{newKey}</p>
      )}
      {msg && <p className="mt-2 text-xs leading-relaxed text-zinc-500">{msg}</p>}
      <ul className="mt-4 space-y-2">
        {partners.map((partner) => (
          <li key={partner.id} className="flex flex-wrap items-center justify-between gap-2 text-sm">
            <span>
              <strong>{partner.name}</strong> · {partner.keyPrefix}… · {partner.id}
              {partner.revokedAt ? " · revoked" : ""}
              {partner.lastUsedAt ? ` · last used ${new Date(partner.lastUsedAt).toLocaleString()}` : " · never used"}
              <span className="block text-xs text-zinc-500">
                {partner.scopes.join(", ")} · {partner.rateLimitPerMin}/min
                {partner.redirectUris.length ? ` · ${partner.redirectUris.join(", ")}` : " · no redirect URI yet"}
              </span>
            </span>
            {!partner.revokedAt && (
              <button type="button" onClick={() => void revoke(partner.id)}
                className="rounded-full border border-zinc-900/15 px-3 py-1 text-xs font-semibold dark:border-white/15">
                Revoke
              </button>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}

export default function AdminPage() {
  const posts = usePosts();
  const profile = useProfile();
  const planId = usePlan();
  const billingPeriod = useBillingPeriod();
  const session = useSession();
  const isOwner = session?.isOwner === true;
  const isAdmin = isOwner || session?.isAdmin === true;
  const checking = session === null;
  const [tickets, setTickets] = useState<SupportTicket[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [actionBusy, setActionBusy] = useState(false);
  const [actionMsg, setActionMsg] = useState<string | null>(null);
  const [noticeTitle, setNoticeTitle] = useState("");
  const [noticeBody, setNoticeBody] = useState("");
  const [openTicketId, setOpenTicketId] = useState<string | null>(null);
  const [replyDraft, setReplyDraft] = useState("");
  const [ticketCounts, setTicketCounts] = useState<SupportTicketCounts | null>(null);
  const [ticketsError, setTicketsError] = useState("");
  const [ticketsLoading, setTicketsLoading] = useState(true);
  const [ticketBusy, setTicketBusy] = useState<string | null>(null);
  const [ticketsUpdatedAt, setTicketsUpdatedAt] = useState<string | null>(null);
  const [memberSearch, setMemberSearch] = useState("");
  const [showAllMembers, setShowAllMembers] = useState(false);
  const [lastCancel, setLastCancel] = useState<CancelReasonRecord | null>(null);
  const [membersData, setMembersData] = useState<MembersResponse | null>(null);
  const [membersRefreshing, setMembersRefreshing] = useState(false);
  const [membersUpdatedAt, setMembersUpdatedAt] = useState<string | null>(null);
  const [referralInviters, setReferralInviters] = useState<AdminReferralInviter[]>([]);
  const [referralsError, setReferralsError] = useState("");
  const [referralsLoading, setReferralsLoading] = useState(true);
  const [referralsUpdatedAt, setReferralsUpdatedAt] = useState<string | null>(null);
  const [openReferralId, setOpenReferralId] = useState<string | null>(null);
  const [grantPlan, setGrantPlan] = useState<PlanId>("professional");
  const [grantDuration, setGrantDuration] = useState<string>("1-month");
  const [grantCustomDays, setGrantCustomDays] = useState<string>("45");
  const [grantCustomDate, setGrantCustomDate] = useState<string>("");

  const refreshReferrals = useCallback(async () => {
    try {
      const res = await fetch("/api/admin/referrals", { cache: "no-store" });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error ?? "Could not load referrals.");
      setReferralInviters(Array.isArray(data.inviters) ? data.inviters : []);
      setReferralsError("");
      setReferralsUpdatedAt(data.checkedAt ?? new Date().toISOString());
    } catch (e) {
      setReferralsError(e instanceof Error ? e.message : "Could not load referrals.");
    } finally {
      setReferralsLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!isAdmin) return;
    void refreshReferrals();
    const onFocus = () => { void refreshReferrals(); };
    window.addEventListener("focus", onFocus);
    return () => window.removeEventListener("focus", onFocus);
  }, [isAdmin, refreshReferrals]);

  const refreshMembers = useCallback(async () => {
    setMembersRefreshing(true);
    try {
      const res = await fetch("/api/admin/members", { cache: "no-store" });
      if (res.ok) {
        const data = (await res.json()) as MembersResponse;
        setMembersData(data);
        setMembersUpdatedAt(data.checkedAt ?? new Date().toISOString());
      }
    } catch {  } finally {
      setMembersRefreshing(false);
    }
  }, []);

  useEffect(() => {
    if (!isAdmin) return;
    void refreshMembers();
    const onFocus = () => { void refreshMembers(); };
    window.addEventListener("focus", onFocus);
    return () => window.removeEventListener("focus", onFocus);
  }, [isAdmin, refreshMembers]);

  useEffect(() => {
    const member = (membersData?.members ?? []).find((m) => m.id === selectedId);
    if (member?.grantedPlan && member.grantedPlan !== "free") {
      setGrantPlan(member.grantedPlan as PlanId);
    }
    // Only when the selected member changes, not on every refresh.
    // eslint-disable-next-line react-hooks/set-state-in-effect, react-hooks/exhaustive-deps
  }, [selectedId]);

  const refreshTickets = useCallback(async () => {
    try {
      const data = await fetchSupportTickets("all");
      setTickets(data.tickets);
      setTicketCounts(data.counts);
      setTicketsError("");
      setTicketsUpdatedAt(new Date().toISOString());
    } catch (e) {
      setTicketsError(e instanceof Error ? e.message : "Could not load support tickets.");
    } finally {
      setTicketsLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!isAdmin) return;
    void refreshTickets();
    const onFocus = () => { void refreshTickets(); };
    const timer = window.setInterval(() => { if (document.visibilityState === "visible") onFocus(); }, SUPPORT_POLL_MS);
    window.addEventListener("focus", onFocus);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("focus", onFocus);
    };
  }, [isAdmin, refreshTickets]);

  const ticketAction = useCallback(async (id: string, payload: Record<string, unknown>) => {
    setTicketBusy(id);
    try {
      const updated = await postSupportTicketAction(id, payload);
      setTickets((prev) => prev.map((t) => (t.id === id ? updated : t)));
      if (payload.action === "reply") setReplyDraft("");
      await refreshTickets();
    } catch (e) {
      setTicketsError(e instanceof Error ? e.message : "Support action failed.");
    } finally {
      setTicketBusy(null);
    }
  }, [refreshTickets]);

  useEffect(() => {
    clearLegacyOwnerUnlock();
  }, []);

  useEffect(() => {
    const refreshCancel = () => setLastCancel(loadLastCancelReason());
    refreshCancel();
    window.addEventListener(PLAN_CHANGED_EVENT, refreshCancel);
    window.addEventListener("storage", refreshCancel);
    return () => {
      window.removeEventListener(PLAN_CHANGED_EVENT, refreshCancel);
      window.removeEventListener("storage", refreshCancel);
    };
  }, []);

  if (checking) {
    return <div aria-hidden className="min-h-[40vh]" />;
  }
  if (!isAdmin) {
    notFound();
  }

  const selectedMember = (membersData?.members ?? []).find((m) => m.id === selectedId) ?? null;
  const runAction = async (action: string, value: Record<string, unknown> = {}, confirmText?: string) => {
    if (!selectedMember) return;
    if (confirmText && !window.confirm(confirmText)) return;
    setActionBusy(true); setActionMsg(null);
    try {
      const res = await fetch("/api/admin/members/action", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ memberId: selectedMember.id, action, value }),
      });
      const data = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string };
      if (!res.ok || !data.ok) throw new Error(data.error ?? "Action failed.");
      setActionMsg("Done ✓");
      if (action === "delete") setSelectedId(null);
      await refreshMembers();
    } catch (e) {
      setActionMsg(e instanceof Error ? e.message : "Action failed.");
    } finally { setActionBusy(false); }
  };
  const sendNoticeAll = async () => {
    if (!noticeTitle.trim() || !noticeBody.trim()) return;
    if (!window.confirm("Send this notice to ALL members?")) return;
    setActionBusy(true);
    try {
      const res = await fetch("/api/admin/members/action", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ memberId: null, action: "send-notice", value: { title: noticeTitle.trim(), body: noticeBody.trim() } }),
      });
      const data = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string };
      if (!res.ok || !data.ok) throw new Error(data.error ?? "Failed.");
      setActionMsg("Notice sent to all members ✓"); setNoticeTitle(""); setNoticeBody("");
    } catch (e) { setActionMsg(e instanceof Error ? e.message : "Failed."); }
    finally { setActionBusy(false); }
  };

  const databaseConnected = membersData?.databaseConnected === true;
  const dbMembers = membersData?.members ?? [];
  const ownerEmail = (session?.user?.email ?? OWNER_EMAIL).toLowerCase();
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
  const billing = membersData?.billing;
  const mrr = billing
    ? billing.mrr
    : dbMembers
        .filter((m) => m.email.toLowerCase() !== ownerEmail)
        .reduce(
          (sum, m) =>
            sum + (PLANS.find((plan) => plan.id === m.plan)?.pricePerMonth ?? 0),
          0,
        );
  const scheduled = posts.filter((p) => p.status === "scheduled").length;
  const posted = posts.filter((p) => p.status === "posted").length;
  const drafts = posts.filter((p) => p.status === "draft").length;
  const openTickets = ticketCounts?.open ?? tickets.filter((t) => t.status === "Open").length;
  const unreadTickets = ticketCounts?.unread ?? tickets.filter((t) => t.supportUnread).length;

  const cancelRows = CANCEL_REASONS.map((reason) => ({
    reason,
    count: lastCancel?.reason === reason ? 1 : 0,
    highlight: lastCancel?.reason === reason,
  })).filter((row) => row.count > 0);
  const cancelMax = Math.max(...cancelRows.map((r) => r.count), 1);
  const deletionFeedback = membersData?.deletionFeedback ?? { total: 0, counts: [], recent: [] };
  const deletionMax = Math.max(...deletionFeedback.counts.map((r) => r.count), 1);
  const planMax = Math.max(...Object.values(planCounts), 1);

  return (
    <div id="overview" className="scroll-mt-24">
      <PageHeader
        title="Control room"
        subtitle="Members, revenue, cancel and deletion reasons and support — in your standalone Admin Console, separate from the member app."
      />

      <div className="mb-6 rounded-2xl border border-amber-400/30 bg-amber-400/[0.08] p-4 text-sm leading-relaxed text-amber-800 dark:text-amber-200">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <p className="min-w-0 flex-1">
            <strong className="font-semibold">{isOwner ? "Owner console." : "Admin console."}</strong> This panel is hidden from regular members. Numbers below are
            real: {databaseConnected
              ? "every registered member from the database is listed below. Payments run through Bachs (sandbox until verification approves live payments); MRR and collected totals come from real Bachs subscriptions and invoices."
              : membersData
                ? "the member database is not connected yet (DATABASE_URL missing on Vercel), so only your owner row shows. Connect Neon and every registration appears here."
                : "loading registered members from the database…"}
          </p>
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={() => void refreshMembers()}
            disabled={membersRefreshing}
            className="rounded-lg bg-red-600 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-red-500 disabled:opacity-60"
          >
            {membersRefreshing ? "Refreshing…" : "↻ Refresh members"}
          </button>
          <span className="text-xs opacity-80">
            {membersUpdatedAt
              ? `Last updated ${new Date(membersUpdatedAt).toLocaleTimeString()}`
              : "Members not loaded yet"}
          </span>
        </div>
        {membersData?.databaseError && (
          <p className="mt-2 rounded-lg bg-red-500/10 px-3 py-2 text-xs font-medium text-red-700 dark:text-red-300">
            Database error: {membersData.databaseError}
          </p>
        )}
        <p className="mt-2 text-xs leading-relaxed opacity-80">
          Signing out hides Admin again. Only the owner and granted admins can open it; member actions are owner-only.
        </p>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        <OverviewCard
          label="Members"
          value={String(totalMembers)}
          hint={databaseConnected ? "Every Google registration, from the database." : "Database not connected yet — showing you, the owner."}
          badge="real"
        />
        <OverviewCard
          label={`Bachs balance${billing?.environment === "sandbox" ? " (sandbox test)" : billing?.environment === "live" ? " (live)" : ""}`}
          value={billing?.balanceTotalUsd != null ? formatMoney(billing.balanceTotalUsd) : "—"}
          hint={
            billing?.balances?.length
              ? billing.balances.map((b) => `${b.currency} available $${b.available.toFixed(2)} · pending $${b.pending.toFixed(2)}${b.reserve ? ` · reserve $${b.reserve.toFixed(2)}` : ""}`).join(" | ") + " — read directly from Bachs, matches your Bachs dashboard total."
              : "Bachs balance unavailable (API scope) — collected totals below are Postbeam-recorded invoices only."
          }
          badge="real"
        />
        <OverviewCard
          label="Monthly recurring revenue (MRR)"
          value={formatMoney(mrr)}
          hint={
            billing
              ? `${billing.activeSubscriptions} active Bachs subscription${billing.activeSubscriptions === 1 ? "" : "s"} (${billing.environment ?? "sandbox"}${billing.source === "bachs" ? ", read from Bachs" : ", database mirror"}). MRR is monthly value of subscriptions (yearly ÷ 12) — not your balance. Postbeam-recorded invoices: $${billing.collectedLive.toFixed(2)} live, $${billing.collectedSandbox.toFixed(2)} sandbox; dashboard test payments/fees can make this differ from the Bachs balance.`
              : "From real Bachs subscriptions."
          }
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
          value={String(referralInviters.reduce((sum, i) => sum + i.earnedCount, 0))}
          hint="Creator friend → free Starter month, Pro friend → free Creator month. Highest friend plan wins, once per friend."
          badge="real"
        />
        <OverviewCard
          label="Open support tickets"
          value={String(openTickets)}
          hint={`${tickets.length} ticket${tickets.length === 1 ? "" : "s"} from members · ${unreadTickets} unread.`}
          badge="real"
        />
      </div>

      {isOwner && <StorageCard />}
      {isOwner && <PartnersCard />}

      <div className="mt-6 grid gap-4 lg:grid-cols-2 xl:grid-cols-3">
        <section className={cardClass} aria-label="Plan distribution">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-semibold text-zinc-900 dark:text-white">Plan distribution</h2>
            <RealBadge />
          </div>
          <p className="mt-1 text-xs text-zinc-500">
            Real members per plan. Owner has Pro access; MRR counts live Bachs subscriptions only.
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

        <section className={cardClass} aria-label="Deletion reasons">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-semibold text-zinc-900 dark:text-white">
              Why members delete
            </h2>
            <RealBadge />
          </div>
          <p className="mt-1 text-xs text-zinc-500">
            From the account-deletion survey — real answers only.
            {deletionFeedback.total > 0
              ? ` ${deletionFeedback.total} deletion${deletionFeedback.total === 1 ? "" : "s"} recorded.`
              : " No account deletions recorded yet."}
          </p>
          <div className="mt-4 space-y-3.5">
            {deletionFeedback.counts.map((row) => (
              <BarRow
                key={row.reason}
                label={row.reason}
                count={row.count}
                max={deletionMax}
              />
            ))}
          </div>
          {deletionFeedback.recent.length > 0 && (
            <div className="mt-4 space-y-2 border-t border-zinc-900/10 pt-3 dark:border-white/10">
              {deletionFeedback.recent.slice(0, 5).map((row, index) => (
                <p key={`${row.email}-${row.createdAt}-${index}`} className="text-xs leading-relaxed text-zinc-500">
                  “{row.reason}”
                  {row.detail ? ` — ${row.detail}` : ""} ({row.email},{" "}
                  {new Date(row.createdAt).toLocaleDateString(undefined, {
                    day: "numeric",
                    month: "short",
                    year: "numeric",
                  })}
                  ).
                </p>
              ))}
            </div>
          )}
        </section>
      </div>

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
              {ownerMatches && (
              <tr
                className="cursor-pointer bg-emerald-400/[0.06] transition hover:bg-emerald-400/[0.1]"
                onClick={() => setSelectedId(null)}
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
                  <span className="block text-xs text-zinc-500">owner · No expiry</span>
                </td>
                <td className="py-3 pr-4 text-zinc-700 dark:text-zinc-300">This browser</td>
                <td className="py-3">
                  <span className="rounded-full border border-emerald-400/30 bg-emerald-400/10 px-2.5 py-1 text-xs font-medium text-emerald-700 dark:text-emerald-300">
                    Active
                  </span>
                </td>
              </tr>
              )}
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
                    onClick={() => setSelectedId((cur) => (cur === member.id ? null : member.id))}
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
                      {member.paidPlan && member.paidPlan !== "free" && (
                        <span className="text-xs text-zinc-500"> · {member.billingPeriod ?? "monthly"}</span>
                      )}
                      <span className="block whitespace-nowrap text-xs text-zinc-500">
                        {member.planSource && member.planSource !== "free"
                          ? `${member.planSource === "owner" ? "owner" : member.planSource} · `
                          : ""}
                        {memberPlanDateLabel(member, (iso) => adminDate(iso))}
                        {member.planSource === "granted" && member.grantUntil
                          ? ` (${grantCountdown(member.grantUntil)})`
                          : member.planSource === "referral" && member.rewardUntil
                            ? ` (${grantCountdown(member.rewardUntil)})`
                            : member.planSource === "paid" && member.currentPeriodEnd
                              ? ` (${grantCountdown(member.currentPeriodEnd)})`
                              : ""}
                      </span>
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
              <div className="flex min-w-0 items-center gap-3">
                <Avatar src={selectedMember.avatarUrl} name={selectedMember.name || selectedMember.email} size={44} />
                <div className="min-w-0">
                  <p className="break-words font-semibold text-zinc-900 dark:text-white">{selectedMember.name || selectedMember.email}</p>
                  <p className="break-all text-sm text-zinc-600 dark:text-zinc-400">@{usernameOf(selectedMember.email)} · {selectedMember.email}</p>
                </div>
              </div>
              <button type="button" onClick={() => setSelectedId(null)}
                className="rounded-lg border border-zinc-900/15 px-3 py-1.5 text-xs font-medium dark:border-white/15">Close</button>
            </div>
            <dl className="mt-4 grid grid-cols-2 gap-x-3 gap-y-3 text-sm sm:grid-cols-3">
              {[
                ["Plan", PLANS.find((pl) => pl.id === selectedMember.plan)?.name ?? selectedMember.plan],
                ["Paid plan", PLANS.find((pl) => pl.id === (selectedMember.paidPlan ?? selectedMember.plan))?.name ?? selectedMember.plan],
                ["Plan source", selectedMember.email.toLowerCase() === ownerEmail ? "Owner" : selectedMember.planSource === "granted" ? "Granted by you" : selectedMember.planSource === "referral" ? "Referral reward" : selectedMember.planSource === "paid" ? (selectedMember.billingProvider === "paystack" ? "Paid (Paystack auto-renew, NGN)" : "Paid (Bachs)") : "Free"],
                ["Subscription start", adminDate(selectedMember.subscriptionStartedAt ?? selectedMember.currentPeriodStart)],
                ["Current period ends", adminDate(selectedMember.currentPeriodEnd)],
                [subscriptionIsCancelled(selectedMember) && selectedMember.currentPeriodEnd ? "Cancelled — access ends" : "Next billing / renewal", subscriptionIsCancelled(selectedMember) ? (selectedMember.currentPeriodEnd ? `${adminDate(selectedMember.currentPeriodEnd)} (${grantCountdown(selectedMember.currentPeriodEnd)})` : "—") : selectedMember.currentPeriodEnd ? `${adminDate(selectedMember.currentPeriodEnd)} (${grantCountdown(selectedMember.currentPeriodEnd)})` : "—"],
                ["Granted plan", selectedMember.grantedPlan ? grantIsActive(selectedMember.grantedPlan, selectedMember.grantUntil) ? `${PLANS.find((pl) => pl.id === selectedMember.grantedPlan)?.name ?? selectedMember.grantedPlan}${selectedMember.grantUntil ? ` until ${adminDate(selectedMember.grantUntil)} (${grantCountdown(selectedMember.grantUntil)})` : " — no expiry"}` : `${PLANS.find((pl) => pl.id === selectedMember.grantedPlan)?.name ?? selectedMember.grantedPlan} — expired ${adminDate(selectedMember.grantUntil)}` : "None"],
                ["Granted until", selectedMember.grantedPlan ? (selectedMember.grantUntil ? adminDate(selectedMember.grantUntil) : "No expiry") : "—"],
                ["Referral reward", selectedMember.rewardPlan && selectedMember.rewardUntil && new Date(selectedMember.rewardUntil).getTime() > Date.now() ? `Free ${PLANS.find((pl) => pl.id === selectedMember.rewardPlan)?.name ?? selectedMember.rewardPlan} until ${adminDate(selectedMember.rewardUntil)}` : "None"],
                ["Referral until", selectedMember.rewardPlan ? adminDate(selectedMember.rewardUntil) : "—"],
                ["Role", selectedMember.email.toLowerCase() === ownerEmail ? "Owner" : selectedMember.role],
                ["Status", selectedMember.blocked ? `Blocked${selectedMember.blockReason ? ` — ${selectedMember.blockReason}` : ""}` : selectedMember.status],
                ["Joined", selectedMember.createdAt ? new Date(selectedMember.createdAt).toLocaleDateString() : "—"],
                ["Last seen", selectedMember.lastSeenAt ? new Date(selectedMember.lastSeenAt).toLocaleString() : "—"],
                ["X credits", `${selectedMember.xCredits ?? 0} credits`],
              ].map(([k, v]) => (
                <div key={k}>
                  <dt className="text-xs font-semibold uppercase tracking-wide text-zinc-500">{k}</dt>
                  <dd className="mt-0.5 text-zinc-800 dark:text-zinc-200">{v}</dd>
                </div>
              ))}
            </dl>
            {actionMsg && <p className="mt-3 rounded-lg bg-zinc-900/[0.04] px-3 py-2 text-sm dark:bg-white/[0.06]" role="status">{actionMsg}</p>}
            {isOwner && selectedMember.email.toLowerCase() !== ownerEmail ? (
              <div className="mt-5 space-y-4">
                <div className="rounded-xl border border-zinc-900/10 p-3 dark:border-white/10">
                  <p className="text-xs font-semibold uppercase tracking-wide text-zinc-500">Give a plan (with a time limit)</p>
                  <p className="mt-1 text-xs leading-relaxed text-zinc-500">
                    A granted plan sits on top of what they pay for. When the time runs out they automatically return to their paid/referral/Free plan — no action needed. It never cancels or replaces a Bachs subscription.
                  </p>
                  <div className="mt-3 flex flex-wrap items-end gap-2">
                    <label className="text-xs font-medium text-zinc-600 dark:text-zinc-400">
                      Plan
                      <select value={grantPlan} onChange={(e) => setGrantPlan(e.target.value as PlanId)}
                        className="mt-1 block rounded-lg border border-zinc-900/15 bg-transparent px-3 py-2 text-sm dark:border-white/15">
                        {PLANS.filter((pl) => pl.id !== "free").map((pl) => (
                          <option key={pl.id} value={pl.id} disabled={PLAN_RANK[pl.id] < PLAN_RANK[(selectedMember.paidPlan ?? "free") as PlanId]}>
                            {pl.name}{PLAN_RANK[pl.id] < PLAN_RANK[(selectedMember.paidPlan ?? "free") as PlanId] ? " (below their paid plan)" : ""}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="text-xs font-medium text-zinc-600 dark:text-zinc-400">
                      For how long
                      <select value={grantDuration} onChange={(e) => setGrantDuration(e.target.value)}
                        className="mt-1 block rounded-lg border border-zinc-900/15 bg-transparent px-3 py-2 text-sm dark:border-white/15">
                        {GRANT_DURATION_PRESETS.map((d) => (
                          <option key={d.id} value={d.id}>{d.label}</option>
                        ))}
                        <option value="custom-days">Custom days…</option>
                        <option value="custom-date">Until a date…</option>
                        <option value="permanent">No expiry (permanent)</option>
                      </select>
                    </label>
                    {grantDuration === "custom-days" && (
                      <label className="text-xs font-medium text-zinc-600 dark:text-zinc-400">
                        Days
                        <input type="number" min={1} max={3650} value={grantCustomDays}
                          onChange={(e) => setGrantCustomDays(e.target.value)}
                          className="mt-1 block w-24 rounded-lg border border-zinc-900/15 bg-transparent px-3 py-2 text-sm dark:border-white/15" />
                      </label>
                    )}
                    {grantDuration === "custom-date" && (
                      <label className="text-xs font-medium text-zinc-600 dark:text-zinc-400">
                        Expiry date
                        <input type="date" value={grantCustomDate}
                          onChange={(e) => setGrantCustomDate(e.target.value)}
                          className="mt-1 block rounded-lg border border-zinc-900/15 bg-transparent px-3 py-2 text-sm dark:border-white/15" />
                      </label>
                    )}
                  </div>
                  <div className="mt-3 flex flex-wrap gap-2">
                    <button type="button" disabled={actionBusy}
                      onClick={() => {
                        const preset = GRANT_DURATION_PRESETS.find((d) => d.id === grantDuration);
                        const value: Record<string, unknown> = { plan: grantPlan };
                        let howLong = "";
                        if (grantDuration === "permanent") { value.permanent = true; howLong = "with no expiry"; }
                        else if (grantDuration === "custom-days") { value.durationDays = Number(grantCustomDays); howLong = `for ${grantCustomDays} days from today`; }
                        else if (grantDuration === "custom-date") {
                          if (!grantCustomDate) { setActionMsg("Pick an expiry date first."); return; }
                          value.expiresAt = new Date(`${grantCustomDate}T23:59:59`).toISOString();
                          howLong = `until ${new Date(`${grantCustomDate}T12:00:00`).toLocaleDateString()}`;
                        } else if (preset) { value.durationDays = preset.days; howLong = `for ${preset.label} from today`; }
                        void runAction("set-plan", value, `Give ${selectedMember.email} ${PLANS.find((pl) => pl.id === grantPlan)?.name} ${howLong}? After that they return to their previous plan automatically.`);
                      }}
                      className="rounded-lg bg-red-600 px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-50">
                      Grant / change plan
                    </button>
                    {grantIsActive(selectedMember.grantedPlan, selectedMember.grantUntil) && selectedMember.grantUntil && grantDuration !== "permanent" && grantDuration !== "custom-date" && (
                      <button type="button" disabled={actionBusy}
                        onClick={() => {
                          const preset = GRANT_DURATION_PRESETS.find((d) => d.id === grantDuration);
                          const days = grantDuration === "custom-days" ? Number(grantCustomDays) : preset?.days;
                          if (!days) return;
                          void runAction("set-plan", { plan: grantPlan, durationDays: days, extend: true },
                            `Extend ${selectedMember.email}'s ${PLANS.find((pl) => pl.id === grantPlan)?.name} grant by ${days} days from its current expiry (${new Date(selectedMember.grantUntil as string).toLocaleDateString()})?`);
                        }}
                        className="rounded-lg border border-red-500/40 px-3 py-1.5 text-xs font-semibold text-red-700 disabled:opacity-50 dark:text-red-300">
                        Extend current grant
                      </button>
                    )}
                    {selectedMember.grantedPlan && (
                      <button type="button" disabled={actionBusy}
                        onClick={() => void runAction("remove-plan-grant", {}, `Remove the granted plan from ${selectedMember.email}? They keep their paid/referral/Free plan.`)}
                        className="rounded-lg border border-zinc-900/15 px-3 py-1.5 text-xs font-medium disabled:opacity-50 dark:border-white/15">
                        Remove grant
                      </button>
                    )}
                  </div>
                </div>
                <div className="flex flex-wrap gap-2">
                  {selectedMember.blocked ? (
                    <button type="button" disabled={actionBusy} onClick={() => void runAction("unblock", {}, `Unblock ${selectedMember.email}?`)}
                      className="rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-50">Unblock</button>
                  ) : (
                    <button type="button" disabled={actionBusy}
                      onClick={() => { const r = window.prompt("Block reason (shown to member):", ""); if (r !== null) void runAction("block", { reason: r }, `Block ${selectedMember.email}?`); }}
                      className="rounded-lg bg-amber-600 px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-50">Block</button>
                  )}
                  {selectedMember.role === "admin" ? (
                    <button type="button" disabled={actionBusy} onClick={() => void runAction("revoke-admin", {}, `Remove admin from ${selectedMember.email}?`)}
                      className="rounded-lg border border-zinc-900/15 px-3 py-1.5 text-xs font-medium disabled:opacity-50 dark:border-white/15">Revoke admin</button>
                  ) : (
                    <button type="button" disabled={actionBusy} onClick={() => void runAction("grant-admin", {}, `Grant admin to ${selectedMember.email}? They can open Admin and view members/support.`)}
                      className="rounded-lg bg-violet-600 px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-50">Grant admin</button>
                  )}
                  <button type="button" disabled={actionBusy} onClick={() => void runAction("reset-connections", {}, `Force-disconnect all platforms for ${selectedMember.email} on their next visit?`)}
                    className="rounded-lg border border-zinc-900/15 px-3 py-1.5 text-xs font-medium disabled:opacity-50 dark:border-white/15">Reset connections</button>
                  <button type="button" disabled={actionBusy}
                    onClick={() => { const a = window.prompt("X credits to add or remove (e.g. 100 to add, -50 to remove). This only changes X posting credits, not account credits:", ""); if (a) { const amount = Number(a); void runAction("adjust-x-credits", { amount }, `${amount < 0 ? "Remove" : "Add"} ${Math.abs(amount)} X credits ${amount < 0 ? "from" : "to"} ${selectedMember.email}?`); } }}
                    className="rounded-lg border border-zinc-900/15 px-3 py-1.5 text-xs font-medium disabled:opacity-50 dark:border-white/15">Add / remove X credits</button>
                  <button type="button" disabled={actionBusy}
                    onClick={() => { const a = window.prompt("Refund amount in $ (recorded as credit; refund the card in the Bachs dashboard):", ""); if (a) void runAction("refund-record", { amount: Number(a) }, `Record $${a} refund as credit for ${selectedMember.email}? This records credit only — refund the actual payment in Bachs.`); }}
                    className="rounded-lg border border-zinc-900/15 px-3 py-1.5 text-xs font-medium disabled:opacity-50 dark:border-white/15">Record refund</button>
                  <button type="button" disabled={actionBusy}
                    onClick={() => void runAction("delete", {}, `DELETE ${selectedMember.email} permanently? This cannot be undone.`)}
                    className="rounded-lg bg-red-600 px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-50">Delete member</button>
                </div>
                <div className="rounded-xl border border-zinc-900/10 p-3 dark:border-white/10">
                  <p className="text-xs font-semibold uppercase tracking-wide text-zinc-500">Send notice</p>
                  <input value={noticeTitle} onChange={(e) => setNoticeTitle(e.target.value)} placeholder="Title"
                    className="mt-2 w-full rounded-lg border border-zinc-900/15 bg-transparent px-3 py-2 text-sm dark:border-white/15" />
                  <textarea value={noticeBody} onChange={(e) => setNoticeBody(e.target.value)} placeholder="Message shown on their dashboard…" rows={2}
                    className="mt-2 w-full rounded-lg border border-zinc-900/15 bg-transparent px-3 py-2 text-sm dark:border-white/15" />
                  <div className="mt-2 flex flex-wrap gap-2">
                    <button type="button" disabled={actionBusy || !noticeTitle.trim() || !noticeBody.trim()}
                      onClick={() => void runAction("send-notice", { title: noticeTitle.trim(), body: noticeBody.trim() })}
                      className="rounded-lg bg-sky-600 px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-50">Send to this member</button>
                    <button type="button" disabled={actionBusy || !noticeTitle.trim() || !noticeBody.trim()}
                      onClick={() => void sendNoticeAll()}
                      className="rounded-lg border border-sky-500/40 px-3 py-1.5 text-xs font-semibold text-sky-700 disabled:opacity-50 dark:text-sky-300">Send to all members</button>
                  </div>
                </div>
              </div>
            ) : (
              <p className="mt-4 text-xs text-zinc-500">
                {isOwner ? "Owner account — protected from changes here." : "Admin view — member actions are owner-only."}
              </p>
            )}
          </div>
        )}
      </section>

      <section id="tickets" className={`${cardClass} mt-6 scroll-mt-24`} aria-label="Recent support tickets">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-semibold text-zinc-900 dark:text-white">
            Support tickets — click one to reply
            {unreadTickets > 0 && (
              <span className="ml-2 rounded-full bg-red-600 px-2 py-0.5 text-xs font-semibold text-white">
                {unreadTickets} unread
              </span>
            )}
            <span className="ml-2 text-xs font-normal text-zinc-500">
              {openTickets} open · {ticketCounts?.answered ?? tickets.filter((t) => t.status === "Answered").length} answered · {ticketCounts?.closed ?? tickets.filter((t) => t.status === "Closed").length} closed
              {ticketsUpdatedAt ? ` · updated ${new Date(ticketsUpdatedAt).toLocaleTimeString()}` : ""}
            </span>
          </h2>
          <div className="flex items-center gap-2">
            <button type="button" onClick={() => void refreshTickets()} className="rounded-lg border border-zinc-900/10 px-3 py-1.5 text-xs font-medium dark:border-white/10">
              ↻ Refresh tickets
            </button>
            <RealBadge />
          </div>
        </div>
        {ticketsError && (
          <p role="alert" className="mt-3 rounded-xl border border-red-400/30 bg-red-400/10 p-4 text-sm text-red-700 dark:text-red-300">{ticketsError}</p>
        )}
        {ticketsLoading ? (
          <p className="mt-3 text-sm text-zinc-500">Loading member tickets…</p>
        ) : tickets.length === 0 ? (
          <p className="mt-3 text-sm leading-relaxed text-zinc-600 dark:text-zinc-400">
            No member tickets yet. When a member writes in from{" "}
            <Link href="/support" className="font-medium text-red-600 underline underline-offset-4 dark:text-red-400">
              Support
            </Link>
            , it appears here and you can continue the discussion.
          </p>
        ) : (
          <ul className="mt-4 divide-y divide-zinc-900/[0.06] dark:divide-white/[0.06]">
            {tickets.map((ticket) => {
              const open = openTicketId === ticket.id;
              return (
                <li key={ticket.id} className="py-3">
                  <button
                    type="button"
                    onClick={() => {
                      setOpenTicketId(open ? null : ticket.id);
                      setReplyDraft("");
                      if (!open && ticket.supportUnread) void ticketAction(ticket.id, { action: "read" });
                    }}
                    aria-expanded={open}
                    className="flex w-full flex-wrap items-center gap-x-3 gap-y-1 text-left"
                  >
                    <span className="font-mono text-xs font-semibold text-zinc-500">{ticket.id}</span>
                    <span className="min-w-0 flex-1 truncate text-sm font-medium text-zinc-900 dark:text-white">
                      {ticket.subject}
                    </span>
                    <span className="text-xs text-zinc-500">{ticket.category}</span>
                    {ticket.supportUnread && <span className="rounded-full bg-red-600 px-2 py-0.5 text-[10px] font-semibold text-white">NEW</span>}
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
From <span className="font-medium text-zinc-800 dark:text-zinc-200">{ticket.memberName ? `${ticket.memberName} · ` : ""}{ticket.email}</span>
                      </p>
                      {(ticket.messages ?? []).map((msg) => (
                        <div
                          key={msg.id}
                          className={msg.sender === "support"
                            ? "rounded-xl border border-red-500/25 bg-red-500/[0.06] p-4"
                            : "rounded-xl bg-zinc-900/[0.03] p-4 dark:bg-white/[0.04]"}
                        >
                          <p className={`text-xs font-semibold ${msg.sender === "support" ? "text-red-700 dark:text-red-300" : "text-zinc-500"}`}>
                            {msg.sender === "support" ? "You (Postbeam Support)" : ticket.memberName || ticket.email} · {new Date(msg.createdAt).toLocaleString()}
                          </p>
                          <p className="mt-1 whitespace-pre-line text-sm leading-relaxed text-zinc-800 dark:text-zinc-200">
                            {msg.body}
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
                          disabled={ticketBusy === ticket.id || !replyDraft.trim()}
                          onClick={() => void ticketAction(ticket.id, { action: "reply", body: replyDraft })}
                          className="rounded-xl bg-red-600 px-4 py-2 text-sm font-semibold text-white transition hover:bg-red-500 disabled:cursor-not-allowed disabled:opacity-40"
                        >
                          {ticketBusy === ticket.id ? "Sending…" : "Send reply as Postbeam Support"}
                        </button>
                        {ticket.status !== "Closed" ? (
                          <button
                            type="button"
                            disabled={ticketBusy === ticket.id} onClick={() => void ticketAction(ticket.id, { action: "close" })}
                            className="rounded-xl border border-zinc-900/15 px-4 py-2 text-sm font-medium text-zinc-700 transition hover:bg-zinc-900/5 dark:border-white/15 dark:text-zinc-300 dark:hover:bg-white/5"
                          >
                            Close ticket
                          </button>
                        ) : (
                          <button
                            type="button"
                            disabled={ticketBusy === ticket.id} onClick={() => void ticketAction(ticket.id, { action: "reopen" })}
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

      <section id="referrals" className={`${cardClass} mt-6 scroll-mt-24`} aria-label="Referrals">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 className="font-semibold text-zinc-900 dark:text-white">
              Referrals — who invited whom
            </h2>
            <p className="mt-1 text-sm text-zinc-500">
              {referralInviters.reduce((sum, i) => sum + i.invitedCount, 0)} invited ·{" "}
              {referralInviters.reduce((sum, i) => sum + i.earnedCount, 0)} rewards earned
              {referralsUpdatedAt ? ` · updated ${new Date(referralsUpdatedAt).toLocaleTimeString()}` : ""}
            </p>
          </div>
          <button
            type="button"
            onClick={() => void refreshReferrals()}
            className="rounded-xl border border-zinc-900/15 px-3.5 py-1.5 text-sm font-medium dark:border-white/15"
          >
            ↻ Refresh referrals
          </button>
        </div>
        {referralsError && (
          <p role="alert" className="mt-3 rounded-xl border border-red-400/30 bg-red-400/10 p-4 text-sm text-red-700 dark:text-red-300">{referralsError}</p>
        )}
        {referralsLoading ? (
          <p className="mt-3 text-sm text-zinc-500">Loading referrals…</p>
        ) : referralInviters.length === 0 ? (
          <p className="mt-3 text-sm text-zinc-500">
            No referrals yet. When a member shares their link from Referrals
            and a friend signs up through it, it shows here.
          </p>
        ) : (
          <ul className="mt-2 divide-y divide-zinc-900/5 dark:divide-white/5">
            {referralInviters.map((inviter) => {
              const open = openReferralId === inviter.inviterId;
              const inviterLabel = inviter.inviterName || inviter.inviterEmail;
              return (
              <li key={inviter.inviterId}>
                <button
                  type="button"
                  aria-expanded={open}
                  onClick={() => setOpenReferralId((cur) => (cur === inviter.inviterId ? null : inviter.inviterId))}
                  className="flex w-full items-center gap-3 py-3 text-left transition hover:bg-zinc-900/[0.04] dark:hover:bg-white/[0.04]"
                >
                  <Avatar src={inviter.inviterAvatarUrl} name={inviterLabel} size={32} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-medium text-zinc-900 dark:text-white">{inviterLabel}</span>
                    <span className="block break-all text-xs text-zinc-500">{inviter.inviterEmail}</span>
                  </span>
                  <span className="shrink-0 text-sm text-zinc-600 dark:text-zinc-400">
                    {inviter.invitedCount} invited
                  </span>
                  <span className={`shrink-0 rounded-full border px-2.5 py-1 text-xs font-medium ${
                    inviter.rewardPlan
                      ? "border-emerald-400/30 bg-emerald-400/10 text-emerald-700 dark:text-emerald-300"
                      : "border-zinc-400/25 bg-zinc-400/10 text-zinc-600 dark:text-zinc-400"
                  }`}>
                    {inviter.rewardPlan
                      ? `Free ${planInfo(inviter.rewardPlan as PlanId).name}`
                      : planInfo(inviter.currentPlan as PlanId).name}
                  </span>
                  <span aria-hidden className={`shrink-0 text-zinc-400 transition-transform ${open ? "rotate-180" : ""}`}>▾</span>
                </button>
                {open && (
                  <div className="mb-4 rounded-2xl border border-red-500/25 bg-red-500/[0.05] p-4">
                    <p className="text-sm text-zinc-700 dark:text-zinc-300">
                      {inviterLabel} invited {inviter.invitedCount}{" "}
                      {inviter.invitedCount === 1 ? "person" : "people"} ·{" "}
                      {inviter.earnedCount} {inviter.earnedCount === 1 ? "reward" : "rewards"} earned
                    </p>
                    <p className="mt-1 text-sm font-medium text-zinc-900 dark:text-white">
                      {inviter.rewardPlan
                        ? `Current free plan: ${planInfo(inviter.rewardPlan as PlanId).name}${inviter.rewardUntil ? ` until ${new Date(inviter.rewardUntil).toLocaleDateString()}` : ""}`
                        : `No free plan right now — on ${planInfo(inviter.currentPlan as PlanId).name} (paid ${planInfo(inviter.paidPlan as PlanId).name})`}
                    </p>
                    <ul className="mt-3 divide-y divide-zinc-900/5 dark:divide-white/5">
                      {inviter.friends.map((friend, idx) => {
                        const friendLabel = friend.inviteeName || friend.inviteeEmail;
                        return (
                        <li key={`${friend.inviteeEmail}-${idx}`} className="flex items-center gap-3 py-2.5">
                          <Avatar src={friend.inviteeAvatarUrl} name={friendLabel} size={28} />
                          <span className="min-w-0 flex-1">
                            <span className="block break-words text-sm text-zinc-800 dark:text-zinc-200">
                              {friend.status === "applied"
                                ? `${inviterLabel} invited ${friendLabel} on ${planInfo((friend.friendPlan ?? "free") as PlanId).name} → earned ${planInfo((friend.rewardPlan ?? "free") as PlanId).name} free month`
                                : friend.status === "earned"
                                  ? `${inviterLabel} invited ${friendLabel} on ${planInfo((friend.friendPlan ?? friend.currentPlan) as PlanId).name} → earned ${planInfo((friend.rewardPlan ?? "free") as PlanId).name} free month (applying)`
                                  : `${inviterLabel} invited ${friendLabel} — on ${planInfo(friend.currentPlan as PlanId).name}, no reward yet`}
                            </span>
                            <span className="block break-all text-xs text-zinc-500">
                              {friend.inviteeEmail} · joined {new Date(friend.createdAt).toLocaleDateString()}
                            </span>
                          </span>
                          <span className={`shrink-0 rounded-full border px-2.5 py-1 text-xs font-medium ${
                            friend.status === "applied" || friend.status === "earned"
                              ? "border-emerald-400/30 bg-emerald-400/10 text-emerald-700 dark:text-emerald-300"
                              : "border-zinc-400/25 bg-zinc-400/10 text-zinc-600 dark:text-zinc-400"
                          }`}>
                            {friend.status === "applied" ? "Reward applied" : friend.status === "earned" ? "Reward earned" : "Pending"}
                          </span>
                        </li>
                        );
                      })}
                    </ul>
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
