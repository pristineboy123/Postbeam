"use client";

import { useCallback, useEffect, useState } from "react";
import { PageHeader } from "@/components/ui";
import { planInfo, REFERRAL_REWARDS, type PlanId } from "@/lib/plan";
import { useSession, GOOGLE_SIGN_IN_URL } from "@/lib/useSession";
import { useToasts } from "@/components/Toasts";

interface InvitedFriend {
  id: string;
  inviteeEmail: string;
  inviteeName: string;
  friendPlan: string | null;
  rewardPlan: string | null;
  status: "pending" | "earned" | "applied";
  createdAt: string;
  earnedAt: string | null;
}

interface ReferralData {
  code: string | null;
  link: string | null;
  invited: InvitedFriend[];
  invitedCount: number;
  earnedCount: number;
  rewardPlan: string | null;
  rewardUntil: string | null;
  effectivePlan: PlanId;
  paidPlan: PlanId;
}

const cardClass =
  "rounded-2xl border border-zinc-900/10 dark:border-white/10 bg-zinc-900/[0.03] dark:bg-white/[0.03] p-5";

function planName(id: string | null): string {
  if (!id) return "—";
  return planInfo(id as PlanId).name;
}

export default function ReferralsPage() {
  const session = useSession();
  const { toast } = useToasts();
  const [data, setData] = useState<ReferralData | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);

  const refresh = useCallback(async () => {
    try {
      const res = await fetch("/api/referrals", { cache: "no-store" });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body.error ?? "Could not load referrals.");
      setData(body as ReferralData);
      setError("");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not load referrals.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (session?.signedIn) void refresh();
    else if (session) setLoading(false);
  }, [session, refresh]);

  useEffect(() => {
    const onFocus = () => { if (session?.signedIn) void refresh(); };
    window.addEventListener("focus", onFocus);
    return () => window.removeEventListener("focus", onFocus);
  }, [session, refresh]);

  async function copyLink() {
    if (!data?.link) return;
    try {
      await navigator.clipboard.writeText(data.link);
      toast("Referral link copied");
    } catch {
      toast("Could not copy — your browser blocked it", "error");
    }
  }

  return (
    <div>
      <PageHeader
        title="Referrals"
        subtitle="Invite creators. When a friend pays for Creator or Professional, you earn a free month."
      />

      {!session?.signedIn && !loading ? (
        <section className={cardClass}>
          <p className="text-sm text-zinc-600 dark:text-zinc-400">
            Sign in to get your referral link and see who you have invited.
          </p>
          <a
            href={GOOGLE_SIGN_IN_URL}
            className="mt-4 inline-block rounded-xl bg-red-600 px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-red-500"
          >
            Sign in with Google
          </a>
        </section>
      ) : loading ? (
        <p className="text-sm text-zinc-500">Loading your referrals…</p>
      ) : error ? (
        <section className={cardClass}>
          <p role="alert" className="text-sm text-red-700 dark:text-red-300">{error}</p>
          <button
            type="button"
            onClick={() => void refresh()}
            className="mt-4 rounded-xl border border-zinc-900/15 px-4 py-2 text-sm font-medium dark:border-white/15"
          >
            ↻ Try again
          </button>
        </section>
      ) : data ? (
        <>
          <section className="rounded-2xl border border-emerald-500/25 bg-emerald-500/[0.04] p-5">
            <h2 className="font-semibold text-zinc-900 dark:text-white">
              🎁 Your referral link
            </h2>
            <div className="mt-3 flex flex-wrap gap-2">
              <input
                readOnly
                value={data.link ?? ""}
                aria-label="Your referral link"
                onFocus={(e) => e.target.select()}
                className="min-w-0 flex-1 rounded-xl border border-zinc-900/10 bg-white px-4 py-2.5 text-sm text-zinc-900 outline-none dark:border-white/10 dark:bg-zinc-900 dark:text-white"
              />
              <button
                type="button"
                onClick={() => void copyLink()}
                className="rounded-xl bg-emerald-600 px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-emerald-500"
              >
                Copy link
              </button>
            </div>
            <div className="mt-4 grid gap-3 sm:grid-cols-3">
              <div className="rounded-xl bg-zinc-900/[0.04] p-4 dark:bg-white/[0.04]">
                <p className="text-xs text-zinc-500">Friends invited</p>
                <p className="mt-1 text-2xl font-semibold text-zinc-900 dark:text-white">{data.invitedCount}</p>
              </div>
              <div className="rounded-xl bg-zinc-900/[0.04] p-4 dark:bg-white/[0.04]">
                <p className="text-xs text-zinc-500">Rewards earned</p>
                <p className="mt-1 text-2xl font-semibold text-zinc-900 dark:text-white">{data.earnedCount}</p>
              </div>
              <div className="rounded-xl bg-zinc-900/[0.04] p-4 dark:bg-white/[0.04]">
                <p className="text-xs text-zinc-500">Your free plan now</p>
                <p className="mt-1 text-2xl font-semibold text-zinc-900 dark:text-white">
                  {data.rewardPlan ? planName(data.rewardPlan) : "None yet"}
                </p>
                {data.rewardPlan && data.rewardUntil && (
                  <p className="mt-1 text-xs text-zinc-500">
                    Free until {new Date(data.rewardUntil).toLocaleDateString(undefined, { day: "numeric", month: "long", year: "numeric" })}
                  </p>
                )}
              </div>
            </div>
          </section>

          <section className={`${cardClass} mt-6`}>
            <h2 className="font-semibold text-zinc-900 dark:text-white">How it works</h2>
            <ul className="mt-3 space-y-2 text-sm leading-relaxed text-zinc-600 dark:text-zinc-400">
              {REFERRAL_REWARDS.map(({ friendPlan, rewardPlan }) => (
                <li key={friendPlan}>
                  Friend pays for <strong className="text-zinc-900 dark:text-white">{planName(friendPlan)}</strong>
                  {" "}→ you get <strong className="text-emerald-700 dark:text-emerald-300">{planName(rewardPlan)} free for 1 month</strong>.
                </li>
              ))}
              <li>Friend on Basic or Free → no reward yet. If they upgrade later, your reward lands then.</li>
              <li>Many friends? The <strong className="text-zinc-900 dark:text-white">highest</strong> friend plan sets your reward — one Professional friend earns you Creator, even if the rest are Creator.</li>
              <li>Once per friend, one free month at a time. Rewards don&apos;t stack or bank; after your free month ends, a new friend can earn you another.</li>
            </ul>
          </section>

          <section className={`${cardClass} mt-6`}>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="font-semibold text-zinc-900 dark:text-white">
                People you invited ({data.invitedCount})
              </h2>
              <button
                type="button"
                onClick={() => void refresh()}
                className="rounded-xl border border-zinc-900/15 px-3.5 py-1.5 text-sm font-medium dark:border-white/15"
              >
                ↻ Refresh
              </button>
            </div>
            {data.invited.length === 0 ? (
              <p className="mt-3 text-sm text-zinc-500">
                Nobody yet. Share your link — when a friend signs up through
                it, they appear here.
              </p>
            ) : (
              <ul className="mt-3 divide-y divide-zinc-900/5 dark:divide-white/5">
                {data.invited.map((friend) => (
                  <li key={friend.id} className="flex flex-wrap items-center justify-between gap-2 py-3">
                    <span className="min-w-0">
                      <span className="block truncate text-sm font-medium text-zinc-900 dark:text-white">
                        {friend.inviteeName || friend.inviteeEmail}
                      </span>
                      <span className="block break-all text-xs text-zinc-500">
                        {friend.inviteeEmail} · joined {new Date(friend.createdAt).toLocaleDateString()}
                      </span>
                    </span>
                    <span className={`rounded-full border px-2.5 py-1 text-xs font-medium ${
                      friend.status === "applied"
                        ? "border-emerald-400/30 bg-emerald-400/10 text-emerald-700 dark:text-emerald-300"
                        : "border-zinc-400/25 bg-zinc-400/10 text-zinc-600 dark:text-zinc-400"
                    }`}>
                      {friend.status === "applied"
                        ? `${planName(friend.friendPlan)} friend → ${planName(friend.rewardPlan)} earned`
                        : "Waiting for Creator/Professional"}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </>
      ) : null}
    </div>
  );
}
