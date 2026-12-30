"use client";

import { useState } from "react";
import { useSearchParams } from "next/navigation";
import { Suspense } from "react";
import { GOOGLE_SIGN_IN_URL, useSession } from "@/lib/useSession";

export function ConnectInner({ partnerId }: { partnerId: string }) {
  const params = useSearchParams();
  const session = useSession();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const redirectUri = params.get("redirect_uri") ?? "";
  const state = params.get("state") ?? "";
  const scopes = (params.get("scope") ?? "").split(/[ ,]+/).filter(Boolean);

  async function approve() {
    setBusy(true); setError("");
    try {
      const res = await fetch("/api/connect/approve", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ partnerId, redirectUri, state, scopes }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.redirectUrl) throw new Error(data.error ?? "Could not connect.");
      window.location.href = data.redirectUrl;
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not connect.");
      setBusy(false);
    }
  }

  return (
    <main className="mx-auto flex min-h-screen w-full max-w-md flex-col justify-center px-5">
      <div className="rounded-3xl border border-zinc-900/10 bg-white p-6 shadow-sm dark:border-white/10 dark:bg-zinc-950">
        <h1 className="text-2xl font-extrabold text-zinc-900 dark:text-white">Connect to Postbeam</h1>
        <p className="mt-3 text-sm leading-relaxed text-zinc-600 dark:text-zinc-400">
          This app wants to send your edited videos to your Postbeam account so you can
          schedule or post them instantly. It can upload videos, create drafts, publish
          to platforms you connected, and read publishing status. It never sees your
          password, and you can revoke it anytime in Profile.
        </p>
        {error && <p className="mt-3 text-sm text-red-600">{error}</p>}
        {!redirectUri ? (
          <p className="mt-4 text-sm text-red-600">This connect link is missing its redirect address.</p>
        ) : session === null ? (
          <p className="mt-4 text-sm text-zinc-500">Checking your sign-in…</p>
        ) : !session.signedIn ? (
          <a href={`${GOOGLE_SIGN_IN_URL}?returnTo=${encodeURIComponent(window.location.pathname + window.location.search)}`} className="mt-5 block rounded-full bg-red-600 px-5 py-3 text-center font-semibold text-white">
            Sign in to Postbeam first
          </a>
        ) : (
          <>
            <p className="mt-4 text-sm text-zinc-600 dark:text-zinc-400">
              Signed in as {session.user?.email}
            </p>
            <button onClick={approve} disabled={busy}
              className="mt-4 w-full rounded-full bg-red-600 px-5 py-3 font-semibold text-white disabled:opacity-60">
              {busy ? "Connecting…" : "Approve connection"}
            </button>
          </>
        )}
      </div>
    </main>
  );
}

