"use client";

import { useEffect } from "react";
import { signOut, useSession } from "@/lib/useSession";
import { savePlan } from "@/lib/plan";
import { isPlanId } from "@/lib/features";

export default function MemberGate({ children }: { children: React.ReactNode }) {
  const session = useSession();

  useEffect(() => {
    if (!session?.signedIn) return;
    if (!session.isOwner) {
      savePlan(isPlanId(session.plan) ? session.plan : "free");
    }
    const resetAt = session.connectionsResetAt;
    if (resetAt) {
      const marker = window.localStorage.getItem("postbeam-connections-reset-seen");
      if (!marker || resetAt > marker) {
        window.localStorage.setItem("postbeam-connections-reset-seen", resetAt);
        window.localStorage.removeItem("postbeam-connections-v1");
        void Promise.allSettled([
          fetch("/api/auth/youtube/disconnect", { method: "POST" }),
          fetch("/api/auth/tiktok/disconnect", { method: "POST" }),
          fetch("/api/auth/meta/disconnect", { method: "POST" }),
        ]);
      }
    }
  }, [session]);

  if (session?.blocked) {
    return (
      <div className="mx-auto max-w-lg rounded-2xl border border-red-500/30 bg-red-500/[0.06] p-8 text-center">
        <p className="text-4xl" aria-hidden>⛔</p>
        <h1 className="mt-3 text-2xl font-semibold text-zinc-900 dark:text-white">
          Account suspended
        </h1>
        <p className="mt-2 text-sm leading-relaxed text-zinc-600 dark:text-zinc-400">
          Your Postbeam account has been suspended
          {session.blockReason ? <>: <strong>{session.blockReason}</strong></> : ""}.
          Posting and account access are paused. If you believe this is a
          mistake, contact support at{" "}
          <a href="mailto:postbeamhq@gmail.com" className="font-medium text-red-600 underline underline-offset-4 dark:text-red-400">
            postbeamhq@gmail.com
          </a>.
        </p>
        <button
          type="button"
          onClick={() => void signOut()}
          className="mt-5 rounded-xl bg-red-600 px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-red-500"
        >
          Sign out
        </button>
      </div>
    );
  }
  return <>{children}</>;
}
