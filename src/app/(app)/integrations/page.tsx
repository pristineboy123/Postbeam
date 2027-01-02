"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { PageHeader } from "@/components/ui";

// External integrations (CutX etc.) reuse the same partner-tokens API as
// Profile → Connected apps: GET lists the member's connected apps, POST
// { action: "revoke", id } disconnects one. Connecting starts in the
// external app (it sends the member to /connect/{partnerId} to approve),
// so there is deliberately no connect button here.
interface PartnerToken {
  id: string;
  partnerName: string;
  scopes: string[];
  createdAt: string | null;
  lastUsedAt: string | null;
}

const SCOPE_LABELS: Record<string, string> = {
  "accounts:read": "See your connected accounts",
  "uploads:write": "Upload videos",
  "drafts:write": "Create drafts",
  "posts:publish": "Publish / schedule posts",
  "posts:read": "Check post status",
};

function formatDate(value: string | null): string | null {
  if (!value) return null;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  return new Intl.DateTimeFormat("en", {
    day: "numeric",
    month: "short",
    year: "numeric",
  }).format(date);
}

const primaryButton =
  "inline-block rounded-xl bg-red-600 px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-red-500";
const secondaryButton =
  "inline-block rounded-xl border border-zinc-900/15 px-5 py-2.5 text-sm font-medium text-zinc-800 transition hover:bg-zinc-900/[0.05] dark:border-white/15 dark:text-zinc-100 dark:hover:bg-white/[0.06]";
const dangerButton =
  "inline-block rounded-xl border border-red-600/40 bg-red-600/10 px-5 py-2.5 text-sm font-semibold text-red-700 transition hover:bg-red-600/20 disabled:cursor-not-allowed disabled:opacity-60 dark:text-red-300";
const cardClass =
  "rounded-2xl border border-zinc-900/10 dark:border-white/10 bg-zinc-900/[0.03] dark:bg-white/[0.03] p-5";

export default function IntegrationsPage() {
  const [tokens, setTokens] = useState<PartnerToken[] | null>(null);
  const [loadError, setLoadError] = useState(false);
  const [confirmingId, setConfirmingId] = useState<string | null>(null);
  const [disconnectingId, setDisconnectingId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await fetch("/api/profile/partner-tokens", {
        cache: "no-store",
      });
      if (!res.ok) throw new Error(`partner-tokens failed (${res.status})`);
      const data = (await res.json()) as { tokens: PartnerToken[] };
      setTokens(Array.isArray(data.tokens) ? data.tokens : []);
      setLoadError(false);
    } catch {
      setTokens(null);
      setLoadError(true);
    }
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- load connected apps on mount, same pattern as Profile → Connected apps
    void load();
  }, [load]);

  async function disconnect(token: PartnerToken) {
    setDisconnectingId(token.id);
    setActionError(null);
    try {
      const res = await fetch("/api/profile/partner-tokens", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "revoke", id: token.id }),
      });
      const data = (await res.json().catch(() => ({}))) as { ok?: boolean };
      if (!res.ok || data.ok !== true) throw new Error("revoke failed");
      setConfirmingId(null);
      await load();
    } catch {
      setActionError(
        `Couldn't disconnect ${token.partnerName} just now. Please try again.`,
      );
    } finally {
      setDisconnectingId(null);
    }
  }

  const cutxTokens = (tokens ?? []).filter((t) =>
    t.partnerName.toLowerCase().includes("cutx"),
  );
  const otherTokens = (tokens ?? []).filter(
    (t) => !t.partnerName.toLowerCase().includes("cutx"),
  );

  return (
    <div>
      <PageHeader
        title="Integrations"
        subtitle="External apps connected to your Postbeam account."
      />

      {actionError && (
        <div
          role="alert"
          className="mb-6 rounded-2xl border border-red-500/30 bg-red-500/[0.07] p-4 text-sm leading-relaxed text-red-800 dark:text-red-200"
        >
          {actionError}
        </div>
      )}

      {tokens === null && !loadError ? (
        <p className="text-sm text-zinc-500 dark:text-zinc-400">
          Checking your connected apps…
        </p>
      ) : loadError ? (
        <section className={cardClass}>
          <h2 className="font-semibold text-zinc-900 dark:text-white">
            Couldn&apos;t check your integrations
          </h2>
          <p className="mt-1 max-w-3xl text-sm leading-relaxed text-zinc-600 dark:text-zinc-400">
            We couldn&apos;t load your connected apps just now. That
            doesn&apos;t mean anything is disconnected — please try again.
          </p>
          <button
            type="button"
            onClick={() => {
              setLoadError(false);
              void load();
            }}
            className={`${primaryButton} mt-4`}
          >
            Try again
          </button>
        </section>
      ) : (
        <>
          <section className={cardClass}>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <span
                  aria-hidden
                  className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-zinc-900 text-white ring-1 ring-zinc-900/10 dark:bg-white dark:text-zinc-900 dark:ring-white/10"
                >
                  <svg
                    xmlns="http://www.w3.org/2000/svg"
                    width={22}
                    height={22}
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth={2}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <circle cx="6" cy="6" r="3" />
                    <path d="M8.12 8.12 12 12" />
                    <path d="M20 4 8.12 15.88" />
                    <circle cx="6" cy="18" r="3" />
                    <path d="M14.8 14.8 20 20" />
                  </svg>
                </span>
                <div>
                  <h2 className="font-semibold text-zinc-900 dark:text-white">
                    CutX Studios
                  </h2>
                  <p className="text-sm text-zinc-500 dark:text-zinc-400">
                    Send finished videos from CutX straight to Postbeam to
                    schedule or post.
                  </p>
                </div>
              </div>
              {cutxTokens.length > 0 ? (
                <span className="inline-flex rounded-full border border-emerald-400/30 bg-emerald-400/10 px-2.5 py-1 text-xs font-medium text-emerald-700 dark:text-emerald-300">
                  ✓ Connected
                </span>
              ) : (
                <span className="inline-flex rounded-full border border-zinc-400/20 bg-zinc-400/10 px-2.5 py-1 text-xs font-medium text-zinc-700 dark:text-zinc-300">
                  Not connected
                </span>
              )}
            </div>

            {cutxTokens.length > 0 ? (
              <div className="mt-4 space-y-4">
                {cutxTokens.map((token) => (
                  <ConnectedAppDetails
                    key={token.id}
                    token={token}
                    confirming={confirmingId === token.id}
                    disconnecting={disconnectingId === token.id}
                    onAskConfirm={() => setConfirmingId(token.id)}
                    onCancelConfirm={() => setConfirmingId(null)}
                    onDisconnect={() => void disconnect(token)}
                  />
                ))}
              </div>
            ) : (
              <>
                <ol className="mt-4 list-decimal space-y-1 pl-5 text-sm leading-relaxed text-zinc-600 dark:text-zinc-400">
                  <li>Finish your edit in CutX.</li>
                  <li>
                    Choose <strong className="text-zinc-800 dark:text-zinc-200">Publish to Postbeam</strong> in
                    CutX.
                  </li>
                  <li>Approve the connection here in Postbeam — done.</li>
                </ol>
                <p className="mt-3 text-xs leading-relaxed text-zinc-500 dark:text-zinc-400">
                  Connecting starts inside CutX, so there&apos;s nothing to
                  connect on this page yet.
                </p>
                <a
                  href="https://www.cutxstudios.com"
                  target="_blank"
                  rel="noreferrer"
                  className={`${primaryButton} mt-4`}
                >
                  Open CutX ↗
                </a>
              </>
            )}
          </section>

          {otherTokens.length > 0 && (
            <section className="mt-8">
              <h2 className="mb-3 text-sm font-semibold uppercase tracking-wide text-zinc-500 dark:text-zinc-400">
                Other connected apps
              </h2>
              <div className="grid items-start gap-4 sm:grid-cols-2">
                {otherTokens.map((token) => (
                  <section key={token.id} className={cardClass}>
                    <div className="flex items-center justify-between gap-3">
                      <h3 className="min-w-0 truncate font-semibold text-zinc-900 dark:text-white">
                        {token.partnerName}
                      </h3>
                      <span className="inline-flex shrink-0 rounded-full border border-emerald-400/30 bg-emerald-400/10 px-2.5 py-1 text-xs font-medium text-emerald-700 dark:text-emerald-300">
                        ✓ Connected
                      </span>
                    </div>
                    <div className="mt-4">
                      <ConnectedAppDetails
                        token={token}
                        confirming={confirmingId === token.id}
                        disconnecting={disconnectingId === token.id}
                        onAskConfirm={() => setConfirmingId(token.id)}
                        onCancelConfirm={() => setConfirmingId(null)}
                        onDisconnect={() => void disconnect(token)}
                      />
                    </div>
                  </section>
                ))}
              </div>
            </section>
          )}
        </>
      )}

      <p className="mt-8 text-sm text-zinc-500 dark:text-zinc-400">
        Building an app that should connect to Postbeam?{" "}
        <Link
          href="/developers"
          className="font-semibold text-red-600 underline-offset-4 transition hover:underline dark:text-red-400"
        >
          Developer docs →
        </Link>
      </p>
    </div>
  );
}

function ConnectedAppDetails({
  token,
  confirming,
  disconnecting,
  onAskConfirm,
  onCancelConfirm,
  onDisconnect,
}: {
  token: PartnerToken;
  confirming: boolean;
  disconnecting: boolean;
  onAskConfirm: () => void;
  onCancelConfirm: () => void;
  onDisconnect: () => void;
}) {
  const connectedDate = formatDate(token.createdAt);
  const lastUsedDate = formatDate(token.lastUsedAt);
  const permissions = token.scopes.map(
    (scope) => SCOPE_LABELS[scope] ?? scope,
  );

  return (
    <div>
      {(connectedDate || lastUsedDate) && (
        <p className="text-xs text-zinc-500 dark:text-zinc-400">
          {connectedDate ? `Connected ${connectedDate}` : null}
          {connectedDate && lastUsedDate ? " · " : null}
          {lastUsedDate ? `Last used ${lastUsedDate}` : null}
        </p>
      )}
      {permissions.length > 0 && (
        <div className="mt-3">
          <p className="text-xs font-semibold uppercase tracking-wide text-zinc-500 dark:text-zinc-400">
            Can
          </p>
          <ul className="mt-1.5 flex flex-wrap gap-1.5">
            {permissions.map((label) => (
              <li
                key={label}
                className="inline-flex rounded-full border border-zinc-900/10 bg-zinc-900/[0.04] px-2.5 py-1 text-xs font-medium text-zinc-700 dark:border-white/10 dark:bg-white/[0.05] dark:text-zinc-300"
              >
                {label}
              </li>
            ))}
          </ul>
        </div>
      )}

      {confirming ? (
        <div className="mt-4 rounded-xl border border-amber-400/30 bg-amber-400/[0.08] p-4">
          <p className="text-sm leading-relaxed text-amber-800 dark:text-amber-200">
            Disconnect {token.partnerName}? It will no longer be able to send
            videos to your Postbeam account until you connect it again.
          </p>
          <div className="mt-3 flex flex-wrap gap-3">
            <button
              type="button"
              onClick={onDisconnect}
              disabled={disconnecting}
              className={dangerButton}
            >
              {disconnecting ? "Disconnecting…" : "Yes, disconnect"}
            </button>
            <button
              type="button"
              onClick={onCancelConfirm}
              disabled={disconnecting}
              className={secondaryButton}
            >
              Keep connected
            </button>
          </div>
        </div>
      ) : (
        <div className="mt-4">
          <button type="button" onClick={onAskConfirm} className={dangerButton}>
            Disconnect
          </button>
        </div>
      )}
    </div>
  );
}
