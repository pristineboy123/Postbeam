"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import Avatar from "@/components/Avatar";
import { saveProfile, type Profile } from "@/lib/profile";
import { useProfile } from "@/lib/useProfile";
import { GOOGLE_SIGN_IN_URL, signOut, useSession } from "@/lib/useSession";
import { formatMoney, loadPlanState, planIncludes, planInfo, planNeededFor, yearlyMonthlyEquivalent, yearlyPrice } from "@/lib/plan";
import { loadTickets } from "@/lib/support";
import { loadTemplates } from "@/lib/templates";
import PlatformIcon from "@/components/PlatformIcon";
import { PLATFORMS, type PlatformId } from "@/lib/types";
import { loadPosts } from "@/lib/store";
import { useBillingPeriod, usePlan } from "@/lib/usePlan";
import { useToasts } from "@/components/Toasts";
import { useUpgradePrompt } from "@/components/UpgradeModal";
import LockedFeature from "@/components/LockedFeature";
import { planHasFeature } from "@/lib/features";
import { DELETION_REASONS } from "@/lib/deletionReasons";
import {
  addTeamMember,
  loadTeam,
  removeTeamMember,
  TEAM_CHANGED_EVENT,
  TEAM_ROLES,
  type TeamMember,
  type TeamRole,
} from "@/lib/team";

const TIMEZONES = [
  "Africa/Lagos",
  "Africa/Accra",
  "Africa/Nairobi",
  "Africa/Johannesburg",
  "Europe/London",
  "Europe/Paris",
  "America/New_York",
  "America/Chicago",
  "America/Denver",
  "America/Los_Angeles",
  "Asia/Dubai",
  "Asia/Karachi",
  "Asia/Kolkata",
  "Asia/Singapore",
  "Asia/Tokyo",
  "Australia/Sydney",
  "UTC",
];

const inputClass =
  "mt-1 w-full rounded-xl border border-zinc-900/10 dark:border-white/10 bg-white dark:bg-zinc-900 px-3 py-2.5 text-sm text-zinc-900 dark:text-white outline-none transition focus:border-red-500/60 focus:ring-2 focus:ring-red-600/20";
const labelClass = "block text-sm font-medium text-zinc-700 dark:text-zinc-300";
const cardClass =
  "rounded-2xl border border-zinc-900/10 dark:border-white/10 bg-zinc-900/[0.03] dark:bg-white/[0.03] p-5 sm:p-6";

export default function ProfilePage() {
  const savedProfile = useProfile();
  const session = useSession();
  const { toast } = useToasts();

  useEffect(() => {
    if (session?.signedIn && session.user && !savedProfile.email) {
      saveProfile({ ...savedProfile, email: session.user.email });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session?.signedIn]);
  const [savedMessage, setSavedMessage] = useState("");
  return (
    <div>
      <ProfileForm
        savedMessage={savedMessage}
        key={JSON.stringify(savedProfile)}
        initialProfile={savedProfile}
        onSaved={() => {
          setSavedMessage(
            "Profile saved ✓ Your sidebar and dashboard now show the update.",
          );
          toast("Profile saved");
        }}
        onEdit={() => setSavedMessage("")}
      />
    </div>
  );
}

function ProfileForm({
  initialProfile,
  savedMessage,
  onSaved,
  onEdit,
}: {
  initialProfile: Profile;
  savedMessage: string;
  onSaved: () => void;
  onEdit: () => void;
}) {
  const router = useRouter();
  const plan = planInfo(usePlan());
  const billingPeriod = useBillingPeriod();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [form, setForm] = useState<Profile>(initialProfile);
  const [errorMessage, setErrorMessage] = useState("");

  function update<K extends keyof Profile>(key: K, value: Profile[K]) {
    setForm((prev) => ({ ...prev, [key]: value }));
    onEdit();
  }

  function onPickPicture(file: File | undefined) {
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      setErrorMessage("That file is not an image. Choose a JPG or PNG picture.");
      return;
    }
    const url = URL.createObjectURL(file);
    const img = new window.Image();
    img.onload = () => {
      const max = 256;
      const scale = Math.min(1, max / Math.max(img.width, img.height));
      const canvas = document.createElement("canvas");
      canvas.width = Math.round(img.width * scale);
      canvas.height = Math.round(img.height * scale);
      const ctx = canvas.getContext("2d");
      if (!ctx) return;
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      URL.revokeObjectURL(url);
      update("avatarDataUrl", canvas.toDataURL("image/jpeg", 0.85));
      setErrorMessage("");
    };
    img.onerror = () => setErrorMessage("Could not read that picture. Try another one.");
    img.src = url;
  }

  function onSave() {
    if (!form.name.trim()) {
      setErrorMessage("Your name cannot be empty.");
      return;
    }
    if (form.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email)) {
      setErrorMessage("That email address does not look complete.");
      return;
    }
    try {
      saveProfile({ ...form, name: form.name.trim(), username: form.username.trim() });
      setErrorMessage("");
      onSaved();
    } catch {
      setErrorMessage(
        "Could not save — the picture may be too large for browser storage. Try a smaller picture.",
      );
    }
  }

  const dirty = JSON.stringify(form) !== JSON.stringify(initialProfile);

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") {
        e.preventDefault();
        onSave();
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [form]);

  return (
    <div>
      <div className="sticky top-4 z-30 mb-6 flex flex-wrap items-center gap-3 rounded-2xl border border-zinc-900/10 bg-white/85 px-5 py-4 shadow-sm backdrop-blur dark:border-white/10 dark:bg-zinc-950/85">
        <div className="min-w-0 basis-full sm:basis-auto sm:flex-1">
          <h1 className="text-2xl font-bold tracking-tight text-zinc-900 dark:text-white">Profile</h1>
          <p className="text-sm text-zinc-600 dark:text-zinc-400">
            Your picture, name and personal details.
            {dirty && (
              <span className="ml-2 font-medium text-amber-600 dark:text-amber-400">
                ● Unsaved changes
              </span>
            )}
          </p>
        </div>
        <span className="rounded-full border border-zinc-900/10 bg-zinc-900/[0.04] px-3 py-1.5 text-xs font-semibold text-zinc-700 dark:border-white/10 dark:bg-white/[0.06] dark:text-zinc-200">
          Current plan: {plan.name}
        </span>
        <button
          type="button"
          onClick={onSave}
          disabled={!dirty}
          title={dirty ? "Save all profile changes (Ctrl/Cmd+S)" : "No unsaved changes"}
          className={
            dirty
              ? "rounded-xl bg-red-600 px-6 py-3 text-sm font-semibold text-white shadow transition hover:bg-red-500"
              : "cursor-default rounded-xl bg-zinc-900/10 px-6 py-3 text-sm font-semibold text-zinc-500 dark:bg-white/10 dark:text-zinc-400"
          }
        >
          {dirty ? "Save changes" : "Saved ✓"}
        </button>
      </div>
      {savedMessage && !dirty && (
        <p
          role="status"
          className="mb-6 rounded-2xl border border-emerald-400/30 bg-emerald-400/10 p-4 text-sm text-emerald-800 dark:text-emerald-200"
        >
          {savedMessage}
        </p>
      )}
      {errorMessage && (
        <p
          role="alert"
          className="mb-6 rounded-2xl border border-red-400/30 bg-red-400/10 p-4 text-sm text-red-800 dark:text-red-200"
        >
          {errorMessage}
        </p>
      )}

      <div className="grid gap-6 lg:grid-cols-[1fr_320px]">
        <div className="space-y-6">
          <section className={cardClass}>
            <div className="flex flex-wrap items-center gap-5">
              <Avatar src={form.avatarDataUrl} name={form.name} size={96} />
              <div>
                <h2 className="font-semibold text-zinc-900 dark:text-white">
                  Profile picture
                </h2>
                <div className="mt-3 flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="rounded-xl bg-red-600 px-4 py-2 text-sm font-semibold text-white transition hover:bg-red-500"
                  >
                    Change picture
                  </button>
                  {form.avatarDataUrl && (
                    <button
                      type="button"
                      onClick={() => update("avatarDataUrl", null)}
                      className="rounded-xl border border-zinc-900/15 dark:border-white/15 px-4 py-2 text-sm font-medium text-zinc-800 dark:text-zinc-100 transition hover:bg-zinc-900/5 dark:hover:bg-white/5"
                    >
                      Remove photo
                    </button>
                  )}
                </div>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => onPickPicture(e.target.files?.[0])}
                />
              </div>
            </div>
          </section>

          <section className={cardClass}>
            <h2 className="font-semibold text-zinc-900 dark:text-white">
              Personal details
            </h2>
            <div className="mt-4 grid gap-4 sm:grid-cols-2">
              <label className={labelClass}>
                Full name
                <input
                  value={form.name}
                  onChange={(e) => update("name", e.target.value)}
                  placeholder="Your name"
                  className={inputClass}
                />
              </label>
              <label className={labelClass}>
                Username
                <span className="relative mt-1 block">
                  <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-sm text-zinc-400">
                    @
                  </span>
                  <input
                    value={form.username}
                    onChange={(e) =>
                      update("username", e.target.value.replace(/[^a-zA-Z0-9_]/g, ""))
                    }
                    placeholder="yourusername"
                    className={`${inputClass} mt-0 pl-7`}
                  />
                </span>
              </label>
              <label className={labelClass}>
                Email
                <input
                  type="email"
                  value={form.email}
                  onChange={(e) => update("email", e.target.value)}
                  placeholder="you@example.com"
                  className={inputClass}
                />
              </label>
              <label className={labelClass}>
                Timezone
                <select
                  value={form.timezone}
                  onChange={(e) => update("timezone", e.target.value)}
                  className={inputClass}
                >
                  {TIMEZONES.map((tz) => (
                    <option key={tz} value={tz}>
                      {tz.replace("_", " ")}
                    </option>
                  ))}
                </select>
                <span className="mt-1 block text-xs font-normal text-zinc-500">
                  Scheduled posts go out in this timezone.
                </span>
              </label>
              <label className={`${labelClass} sm:col-span-2`}>
                Bio
                <textarea
                  value={form.bio}
                  onChange={(e) => update("bio", e.target.value)}
                  placeholder="Tell people what you post…"
                  rows={3}
                  maxLength={280}
                  className={inputClass}
                />
                <span className="mt-1 block text-right text-xs font-normal text-zinc-500">
                  {form.bio.length}/280
                </span>
              </label>
            </div>
          </section>

          <SocialHandlesSection form={form} update={update} />

          <AccountSettingsSection form={form} update={update} />

          <TeamSection />

          <ConnectedAppsSection />

        </div>

        <aside className="space-y-6">
          <section className={cardClass}>
            <p className="text-sm text-zinc-600 dark:text-zinc-400">Current plan</p>
            <p className="mt-1 text-xl font-semibold text-zinc-900 dark:text-white">
              {plan.name}
              <span className="ml-2 text-sm font-normal text-zinc-500">
                {plan.pricePerMonth === 0
                  ? "$0/month"
                  : billingPeriod === "yearly"
                    ? `${formatMoney(yearlyPrice(plan))}/year (${formatMoney(yearlyMonthlyEquivalent(plan))}/month, billed yearly)`
                    : `${formatMoney(plan.pricePerMonth)}/month`}
              </span>
            </p>
            <Link
              href="/billing"
              className="mt-4 inline-block rounded-xl bg-red-600 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-red-500"
            >
              View plans &amp; upgrade
            </Link>
          </section>
          <section className={cardClass}>
            <h2 className="font-semibold text-zinc-900 dark:text-white">Account</h2>
            <dl className="mt-3 space-y-2 text-sm">
              <div className="flex justify-between gap-3">
                <dt className="text-zinc-500">Username</dt>
                <dd className="font-medium text-zinc-900 dark:text-white">
                  @{form.username || "—"}
                </dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-zinc-500">Timezone</dt>
                <dd className="font-medium text-zinc-900 dark:text-white">
                  {form.timezone.replace("_", " ")}
                </dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-zinc-500">Sign-in</dt>
                <dd className="font-medium text-zinc-900 dark:text-white">
                  Google
                </dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-zinc-500">Member</dt>
                <dd className="font-medium text-zinc-900 dark:text-white">
                  New member
                </dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-zinc-500">Plan</dt>
                <dd className="font-medium text-zinc-900 dark:text-white">
                  <Link href="/billing" className="underline underline-offset-2">
                    {plan.name} — view plans
                  </Link>
                </dd>
              </div>
            </dl>
          </section>
        </aside>
      </div>

          <section className="mt-6 rounded-2xl border border-red-400/25 bg-red-400/[0.04] p-5 sm:p-6">
            <h2 className="font-semibold text-red-700 dark:text-red-300">Danger zone</h2>
            <div className="mt-4 flex flex-wrap gap-3">
              <button
                type="button"
                onClick={() => void signOut()}
                className="rounded-xl border border-zinc-900/15 dark:border-white/15 px-4 py-2.5 text-sm font-medium text-zinc-800 dark:text-zinc-100 transition hover:bg-zinc-900/5 dark:hover:bg-white/5"
              >
                Sign out
              </button>
              <DeleteAccountButton />
            </div>
            <p className="mt-3 text-xs leading-relaxed text-zinc-500">
              Signing out ends your Google session in Postbeam.
              Deleting removes your account and disconnects your
              platforms in Postbeam.
            </p>
          </section>
    </div>
  );
}

function AccountSettingsSection({
  form,
  update,
}: {
  form: Profile;
  update: <K extends keyof Profile>(key: K, value: Profile[K]) => void;
}) {
  const planId = usePlan();
  const session = useSession();
  const { promptIfLocked } = useUpgradePrompt();
  const { toast } = useToasts();
  function toggleNotification(key: keyof Profile["notifications"]) {
    update("notifications", {
      ...form.notifications,
      [key]: !form.notifications[key],
    });
  }

  function toggleDefaultPlatform(id: PlatformId) {
    const has = form.defaultPlatforms.includes(id);
    if (id === "snapchat" && !has) {
      toast("Snapchat is coming soon — included in Pro at launch.", "info");
      return;
    }
    if (promptIfLocked(id, has)) return;
    update(
      "defaultPlatforms",
      has
        ? form.defaultPlatforms.filter((p) => p !== id)
        : [...form.defaultPlatforms, id],
    );
  }

  function exportData() {
    const data = {
      exportedAt: new Date().toISOString(),
      profile: { ...form, avatarDataUrl: form.avatarDataUrl ? "(image omitted)" : null },
      posts: loadPosts(),
      plan: loadPlanState(),
      templates: loadTemplates(),
      supportTickets: loadTickets(),
      team: loadTeam(),
    };
    const blob = new Blob([JSON.stringify(data, null, 2)], {
      type: "application/json",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `postbeam-my-data-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    toast("Your Postbeam data was downloaded as JSON");
  }

  return (
    <>
      <section className={cardClass}>
        <h2 className="font-semibold text-zinc-900 dark:text-white">
          Sign-in methods
        </h2>
        <p className="mt-1 text-sm leading-relaxed text-zinc-600 dark:text-zinc-400">
          Postbeam uses Google sign-in — there is no Postbeam
          password to remember or change. Your account security is
          managed by Google. Apple sign-in is coming soon.
        </p>
        <div className="mt-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-zinc-900/10 dark:border-white/10 px-4 py-3">
            <div>
              <p className="text-sm font-semibold text-zinc-900 dark:text-white">
                Google
              </p>
              <p className="text-xs text-zinc-500">
                {session?.signedIn
                  ? `Signed in as ${session.user?.email}`
                  : "Sign in with your Google account"}
              </p>
            </div>
            {session?.signedIn ? (
              <span className="inline-flex items-center gap-3">
                <span className="inline-flex rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-1 text-xs font-medium text-emerald-700 dark:text-emerald-300">
                  Connected
                </span>
                <button
                  type="button"
                  onClick={() => void signOut()}
                  className="text-xs font-medium text-zinc-500 underline-offset-4 transition hover:text-zinc-900 hover:underline dark:hover:text-white"
                >
                  Sign out
                </button>
              </span>
            ) : (
              <a
                href={GOOGLE_SIGN_IN_URL}
                className="inline-flex rounded-full bg-red-600 px-3.5 py-1.5 text-xs font-semibold text-white transition hover:bg-red-500"
              >
                Sign in with Google
              </a>
            )}
          </div>
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-zinc-900/10 dark:border-white/10 px-4 py-3">
            <div>
              <p className="text-sm font-semibold text-zinc-900 dark:text-white">
                Apple
              </p>
              <p className="text-xs text-zinc-500">
                Sign in with your Apple ID
              </p>
            </div>
            <span className="inline-flex rounded-full border border-amber-400/30 bg-amber-400/10 px-2.5 py-1 text-xs font-medium text-amber-700 dark:text-amber-300">
              Coming soon
            </span>
          </div>
        </div>
      </section>

      <section className={cardClass}>
        <h2 className="font-semibold text-zinc-900 dark:text-white">
          Notifications
        </h2>
        <div className="mt-2 divide-y divide-zinc-900/10 dark:divide-white/10">
          <ToggleRow
            label="Post published"
            hint="Tell me when a scheduled post goes live"
            checked={form.notifications.postPublished}
            onToggle={() => toggleNotification("postPublished")}
          />
          <ToggleRow
            label="Post failed"
            hint="Alert me immediately if a post cannot publish"
            checked={form.notifications.postFailed}
            onToggle={() => toggleNotification("postFailed")}
          />
          {planHasFeature(planId, "weeklyReport") ? (
          <ToggleRow
            label="Weekly summary"
            hint="Views, likes and your best post, every Monday"
            checked={form.notifications.weeklySummary}
            onToggle={() => toggleNotification("weeklySummary")}
          />
          ) : (
            <div className="py-3"><LockedFeature feature="weeklyReport" /></div>
          )}
        </div>
      </section>

      <section className={cardClass}>
        <h2 className="font-semibold text-zinc-900 dark:text-white">
          Default posting preferences
        </h2>
        <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-400">
          Platforms ticked automatically when you create a post, and
          hashtags added to every caption. Press “Save changes”
          at the top of the page after editing.
        </p>
        <div className="mt-4 flex flex-wrap gap-2">
          {PLATFORMS.map((platform) => {
            const comingSoon = Boolean(platform.comingSoon) || (platform.id === "snapchat");
            const active = !comingSoon && form.defaultPlatforms.includes(platform.id);
            const locked = !comingSoon && !planIncludes(planId, platform.id);
            return (
              <button
                key={platform.id}
                type="button"
                title={comingSoon ? `${platform.name} is coming soon` : locked ? `Needs the ${planNeededFor(platform.id).name} plan` : undefined}
                aria-pressed={active}
                onClick={() => toggleDefaultPlatform(platform.id)}
                className={`inline-flex items-center gap-2 rounded-full border px-3 py-2 text-sm font-medium transition ${
                  comingSoon
                    ? "border-zinc-900/10 dark:border-white/10 text-zinc-400 opacity-70 grayscale hover:opacity-100"
                    : active
                    ? "border-red-600/50 bg-red-600/10 text-zinc-900 dark:text-white"
                    : "border-zinc-900/10 dark:border-white/10 text-zinc-500 hover:bg-zinc-900/5 dark:hover:bg-white/5"
                }`}
              >
                <PlatformIcon id={platform.id} size={20} />
                {platform.name}
                {comingSoon && (
                  <span className="rounded-full bg-amber-400/15 px-2 py-0.5 text-[11px] font-semibold text-amber-700 dark:text-amber-300">
                    Coming soon
                  </span>
                )}
                {locked && !active && (
                  <span className="text-[11px] font-semibold text-red-600 dark:text-red-400">
                    🔒 {planNeededFor(platform.id).name}
                  </span>
                )}
                {active && <span aria-hidden className="text-emerald-500">✓</span>}
              </button>
            );
          })}
        </div>
        <label className={`${labelClass} mt-4`}>
          Default hashtags
          <input
            value={form.defaultHashtags}
            onChange={(e) => update("defaultHashtags", e.target.value)}
            placeholder="#shorts #fyp #animation"
            className={inputClass}
          />
        </label>
      </section>

      <section className={cardClass}>
        <h2 className="font-semibold text-zinc-900 dark:text-white">Your data</h2>
        <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-400">
          Download a copy of everything Postbeam holds for you — profile,
          posts, plan, caption templates and support tickets — as a JSON
          file. See how we protect it on the{" "}
          <Link href="/security" className="font-medium text-red-600 underline decoration-red-500/50 underline-offset-4 hover:text-red-500 dark:text-red-400">
            Security page
          </Link>
          .
        </p>
        <button
          type="button"
          onClick={exportData}
          className="mt-4 rounded-xl border border-zinc-900/15 dark:border-white/15 px-5 py-2.5 text-sm font-semibold text-zinc-800 dark:text-zinc-100 transition hover:bg-zinc-900/5 dark:hover:bg-white/5"
        >
          Export my data
        </button>
      </section>
    </>
  );
}

function ToggleRow({
  label,
  hint,
  checked,
  onToggle,
}: {
  label: string;
  hint: string;
  checked: boolean;
  onToggle: () => void;
}) {
  return (
    <div className="flex items-center justify-between gap-4 py-3">
      <div>
        <p className="text-sm font-medium text-zinc-900 dark:text-white">{label}</p>
        <p className="text-xs text-zinc-500">{hint}</p>
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-label={label}
        onClick={onToggle}
        className={`relative h-7 w-12 shrink-0 rounded-full transition ${
          checked ? "bg-red-600" : "bg-zinc-300 dark:bg-zinc-700"
        }`}
      >
        <span
          aria-hidden
          className={`absolute top-1 h-5 w-5 rounded-full bg-white shadow transition-all ${
            checked ? "left-6" : "left-1"
          }`}
        />
      </button>
    </div>
  );
}

function DeleteAccountButton() {
  const session = useSession();
  const [open, setOpen] = useState(false);
  const [step, setStep] = useState<"reason" | "confirm">("reason");
  const [reason, setReason] = useState("");
  const [detail, setDetail] = useState("");
  const [confirmText, setConfirmText] = useState("");
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState("");
  const isOwner = session?.isOwner === true;

  async function onDelete() {
    setDeleting(true);
    setError("");
    try {
      const res = await fetch("/api/auth/delete-account", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reason, detail: detail.trim() }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        deleted?: boolean; error?: string;
      };
      if (!res.ok || !data.deleted) {
        setError(data.error || "Deletion did not finish. Please try again.");
        setDeleting(false);
        return;
      }
      try {
        for (const key of Object.keys(window.localStorage)) {
          if (key.startsWith("postbeam") || key.startsWith("pristine-")) {
            window.localStorage.removeItem(key);
          }
        }
      } catch {  }
      window.location.href = "/?deleted=1";
    } catch {
      setError("Deletion did not finish. Check your connection and try again.");
      setDeleting(false);
    }
  }

  return (
    <>
      <button
        type="button"
        onClick={() => { setOpen(true); setStep("reason"); setReason(""); setDetail(""); setConfirmText(""); setError(""); }}
        className="rounded-xl border border-red-400/40 px-4 py-2.5 text-sm font-medium text-red-700 dark:text-red-300 transition hover:bg-red-400/10"
      >
        Delete account
      </button>
      {open && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/60 p-4 sm:items-center"
          role="dialog"
          aria-modal="true"
          aria-label="Delete account"
          onClick={() => !deleting && setOpen(false)}
        >
          <div
            className="max-h-[90vh] w-full max-w-md overflow-y-auto rounded-3xl border border-zinc-900/10 bg-white p-6 shadow-2xl dark:border-white/10 dark:bg-zinc-950"
            onClick={(e) => e.stopPropagation()}
          >
            <h2 className="text-lg font-semibold text-zinc-900 dark:text-white">
              {isOwner || step === "confirm"
                ? "Delete your account?"
                : "Why do you want to delete your account?"}
            </h2>
            {isOwner ? (
              <>
                <p className="mt-2 text-sm leading-relaxed text-zinc-600 dark:text-zinc-400">
                  The owner account cannot be deleted — it controls
                  Postbeam Admin. Sign in with a member account to
                  delete that account instead.
                </p>
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  className="mt-5 w-full rounded-xl bg-red-600 px-5 py-3 text-sm font-semibold text-white transition hover:bg-red-500"
                >
                  Keep my account
                </button>
              </>
            ) : step === "reason" ? (
              <>
                <p className="mt-2 text-sm leading-relaxed text-zinc-600 dark:text-zinc-400">
                  One quick question first. It helps us improve Postbeam.
                </p>
                <div className="mt-4 space-y-1.5" role="radiogroup" aria-label="Deletion reason">
                  {DELETION_REASONS.map((option) => (
                    <label
                      key={option}
                      className={`flex cursor-pointer items-center gap-3 rounded-xl border px-4 py-2.5 text-sm transition ${
                        reason === option
                          ? "border-red-600/60 bg-red-600/[0.06] font-medium text-zinc-900 dark:text-white"
                          : "border-zinc-900/10 text-zinc-700 hover:bg-zinc-900/[0.03] dark:border-white/10 dark:text-zinc-300 dark:hover:bg-white/[0.03]"
                      }`}
                    >
                      <input
                        type="radio"
                        name="deletion-reason"
                        value={option}
                        checked={reason === option}
                        onChange={() => setReason(option)}
                        className="accent-red-600"
                      />
                      {option}
                    </label>
                  ))}
                </div>
                {reason === "Other" && (
                  <textarea
                    value={detail}
                    onChange={(e) => setDetail(e.target.value)}
                    placeholder="Tell us more (optional)"
                    rows={3}
                    maxLength={1000}
                    className="mt-3 w-full rounded-xl border border-zinc-900/10 bg-transparent px-4 py-3 text-sm text-zinc-900 outline-none focus:border-red-600/60 dark:border-white/10 dark:text-white"
                  />
                )}
                <div className="mt-5 grid gap-2.5">
                  <button
                    type="button"
                    disabled={!reason}
                    onClick={() => setStep("confirm")}
                    className="w-full rounded-xl bg-red-600 px-5 py-3 text-sm font-semibold text-white transition hover:bg-red-500 disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    Continue
                  </button>
                  <button
                    type="button"
                    onClick={() => setOpen(false)}
                    className="w-full rounded-xl border border-zinc-900/15 px-5 py-3 text-sm font-medium text-zinc-700 transition hover:bg-zinc-900/5 dark:border-white/15 dark:text-zinc-300 dark:hover:bg-white/5"
                  >
                    Keep my account
                  </button>
                </div>
              </>
            ) : (
              <>
                <p className="mt-2 text-sm leading-relaxed text-zinc-600 dark:text-zinc-400">
                  This permanently deletes your Postbeam account
                  {session?.user?.email ? ` (${session.user.email})` : ""},
                  disconnects YouTube, TikTok, Facebook and Instagram
                  in Postbeam, and clears your Postbeam data in this
                  browser. Videos already posted stay on those
                  platforms. This cannot be undone.
                </p>
                <label className="mt-4 block text-sm font-medium text-zinc-700 dark:text-zinc-300">
                  Type DELETE to confirm
                  <input
                    value={confirmText}
                    onChange={(e) => setConfirmText(e.target.value)}
                    placeholder="DELETE"
                    autoComplete="off"
                    className={`${inputClass} mt-1.5`}
                  />
                </label>
                {error && (
                  <p role="alert" className="mt-3 rounded-xl border border-red-400/30 bg-red-400/10 px-3.5 py-2.5 text-sm text-red-700 dark:text-red-300">
                    {error}
                  </p>
                )}
                <div className="mt-5 grid gap-2.5">
                  <button
                    type="button"
                    disabled={confirmText !== "DELETE" || deleting}
                    onClick={() => void onDelete()}
                    className="w-full rounded-xl bg-red-600 px-5 py-3 text-sm font-semibold text-white transition hover:bg-red-500 disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    {deleting ? "Deleting…" : "Permanently delete my account"}
                  </button>
                  <button
                    type="button"
                    disabled={deleting}
                    onClick={() => setOpen(false)}
                    className="w-full rounded-xl border border-zinc-900/15 px-5 py-3 text-sm font-medium text-zinc-700 transition hover:bg-zinc-900/5 disabled:opacity-40 dark:border-white/15 dark:text-zinc-300 dark:hover:bg-white/5"
                  >
                    Keep my account
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </>
  );
}

function SocialHandlesSection({
  form,
  update,
}: {
  form: Profile;
  update: <K extends keyof Profile>(key: K, value: Profile[K]) => void;
}) {
  const planId = usePlan();
  function setHandle(id: PlatformId, value: string) {
    update("socialHandles", { ...form.socialHandles, [id]: value });
  }

  if (!planHasFeature(planId, "linkInBio")) {
    return (
      <section className={cardClass}>
        <h2 className="font-semibold text-zinc-900 dark:text-white">
          Social handles &amp; link-in-bio
        </h2>
        <div className="mt-4"><LockedFeature feature="linkInBio" /></div>
      </section>
    );
  }

  return (
    <section className={cardClass}>
      <h2 className="font-semibold text-zinc-900 dark:text-white">
        Social handles &amp; link-in-bio
      </h2>
      <p className="mt-1 text-sm leading-relaxed text-zinc-600 dark:text-zinc-400">
        Your public handles, shown on your link-in-bio page. Press “Save changes” at the top of
        the page after editing.
      </p>
      <div className="mt-4 grid gap-4 sm:grid-cols-2">
        {PLATFORMS.map((platform) => (
          <label key={platform.id} className={labelClass}>
            <span className="flex items-center gap-2">
              <PlatformIcon id={platform.id} size={18} />
              {platform.name}
              {platform.comingSoon && (
                <span className="rounded-full bg-amber-400/15 px-2 py-0.5 text-[11px] font-semibold text-amber-700 dark:text-amber-300">
                  Coming soon
                </span>
              )}
            </span>
            <span className="relative mt-1 block">
              <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-sm text-zinc-400">
                @
              </span>
              <input
                value={form.socialHandles[platform.id] ?? ""}
                onChange={(e) =>
                  setHandle(platform.id, e.target.value.replace(/^@+/, ""))
                }
                placeholder={
                  platform.comingSoon
                    ? "Optional — add it ready for launch"
                    : "yourhandle"
                }
                aria-label={`${platform.name} handle`}
                className={`${inputClass} mt-0 pl-7`}
              />
            </span>
          </label>
        ))}
      </div>
      {form.username ? (
        <Link
          href={`/u/${form.username}`}
          className="mt-5 inline-block rounded-xl border border-zinc-900/15 px-5 py-2.5 text-sm font-semibold text-zinc-800 transition hover:bg-zinc-900/5 dark:border-white/15 dark:text-zinc-100 dark:hover:bg-white/5"
        >
          Preview link-in-bio →
        </Link>
      ) : (
        <span
          aria-disabled="true"
          className="mt-5 inline-block cursor-not-allowed rounded-xl border border-zinc-900/15 px-5 py-2.5 text-sm font-semibold text-zinc-400 dark:border-white/15"
        >
          Preview link-in-bio →
        </span>
      )}
      <p className="mt-2 text-xs text-zinc-500">
        {form.username
          ? `Opens /u/${form.username} — save first if you just changed your username or handles.`
          : "Set a username above to enable your /u/yourusername link-in-bio page."}
      </p>
    </section>
  );
}

function ConnectedAppsSection() {
  const [tokens, setTokens] = useState<Array<{ id: string; partnerName: string; scopes: string[]; createdAt: string | null; lastUsedAt: string | null }>>([]);
  const load = useCallback(async () => {
    const res = await fetch("/api/profile/partner-tokens", { cache: "no-store" }).catch(() => null);
    if (res?.ok) setTokens(((await res.json()) as { tokens: typeof tokens }).tokens);
  }, []);
  useEffect(() => { void load(); }, [load]);
  async function revoke(id: string) {
    await fetch("/api/profile/partner-tokens", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "revoke", id }),
    }).catch(() => null);
    await load();
  }
  return (
    <section className={cardClass}>
      <h2 className="font-semibold text-zinc-900 dark:text-white">Connected apps</h2>
      <p className="mt-1 text-sm text-zinc-500">
        Apps like CutX that you approved to send videos to Postbeam. Revoke anytime.{" "}
        <Link href="/integrations" className="font-semibold text-red-600 underline-offset-4 transition hover:underline dark:text-red-400">
          Open Integrations →
        </Link>
      </p>
      {tokens.length === 0 ? (
        <p className="mt-3 text-sm text-zinc-500">No connected apps yet.</p>
      ) : (
        <ul className="mt-3 space-y-2">
          {tokens.map((t) => (
            <li key={t.id} className="flex flex-wrap items-center justify-between gap-2 text-sm">
              <span>
                <strong>{t.partnerName}</strong>
                <span className="block text-xs text-zinc-500">
                  {t.scopes.join(", ")}
                  {t.lastUsedAt ? ` · last used ${new Date(t.lastUsedAt).toLocaleString()}` : ""}
                </span>
              </span>
              <button type="button" onClick={() => void revoke(t.id)}
                className="rounded-full border border-zinc-900/15 px-3 py-1 text-xs font-semibold dark:border-white/15">
                Revoke
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function TeamSection() {
  const planId = usePlan();
  const { toast } = useToasts();
  const [members, setMembers] = useState<TeamMember[]>([]);
  const [inviteEmail, setInviteEmail] = useState("");
  const [inviteRole, setInviteRole] = useState<TeamRole>("Editor");
  const [error, setError] = useState("");

  useEffect(() => {
    const refresh = () => setMembers(loadTeam());
    refresh();
    window.addEventListener(TEAM_CHANGED_EVENT, refresh);
    window.addEventListener("storage", refresh);
    return () => {
      window.removeEventListener(TEAM_CHANGED_EVENT, refresh);
      window.removeEventListener("storage", refresh);
    };
  }, []);

  if (planId !== "professional") {
    return (
      <section className={cardClass}>
        <h2 className="font-semibold text-zinc-900 dark:text-white">
          Team seats
          <span className="ml-2 rounded-full bg-red-600/10 px-2.5 py-0.5 text-[11px] font-semibold text-red-600 dark:text-red-400">
            Pro
          </span>
        </h2>
        <p className="mt-1 text-sm leading-relaxed text-zinc-600 dark:text-zinc-400">
          Invite editors, managers and viewers to help run your channels.
          Team seats are part of the Pro plan.
        </p>
        <Link
          href="/billing"
          className="mt-4 inline-block rounded-xl bg-red-600 px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-red-500"
        >
          Upgrade to Pro →
        </Link>
      </section>
    );
  }

  function invite() {
    const email = inviteEmail.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      setError("Enter a valid email address to invite.");
      return;
    }
    if (members.some((m) => m.email === email)) {
      setError("That person is already on your team list.");
      return;
    }
    setError("");
    setMembers(addTeamMember(email, inviteRole));
    setInviteEmail("");
    toast(`Invite saved for ${email} — email sending connects with team accounts`);
  }

  return (
    <section className={cardClass}>
      <h2 className="font-semibold text-zinc-900 dark:text-white">
        Team seats
        <span className="ml-2 rounded-full bg-red-600/10 px-2.5 py-0.5 text-[11px] font-semibold text-red-600 dark:text-red-400">
          Pro
        </span>
      </h2>
      <p className="mt-1 text-sm leading-relaxed text-zinc-600 dark:text-zinc-400">
        Invite people to help run your channels. Honest preview: invites
        are saved in this browser for now — invite emails and shared
        access send/activate when the backend + email service are
        connected.
      </p>

      <div className="mt-4 flex flex-wrap gap-2">
        <input
          type="email"
          value={inviteEmail}
          onChange={(e) => setInviteEmail(e.target.value)}
          placeholder="teammate@example.com"
          aria-label="Invite email"
          className="min-w-0 flex-1 rounded-xl border border-zinc-900/10 bg-white px-3 py-2.5 text-sm text-zinc-900 outline-none transition focus:border-red-500/60 focus:ring-2 focus:ring-red-600/20 dark:border-white/10 dark:bg-zinc-900 dark:text-white"
        />
        <select
          value={inviteRole}
          onChange={(e) => setInviteRole(e.target.value as TeamRole)}
          aria-label="Team role"
          className="rounded-xl border border-zinc-900/10 bg-white px-3 py-2.5 text-sm text-zinc-900 outline-none transition focus:border-red-500/60 dark:border-white/10 dark:bg-zinc-900 dark:text-white"
        >
          {TEAM_ROLES.map((role) => (
            <option key={role} value={role}>
              {role}
            </option>
          ))}
        </select>
        <button
          type="button"
          onClick={invite}
          className="rounded-xl bg-red-600 px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-red-500"
        >
          Invite
        </button>
      </div>
      {error && (
        <p role="alert" className="mt-2 text-sm font-medium text-red-600 dark:text-red-400">
          {error}
        </p>
      )}

      {members.length === 0 ? (
        <p className="mt-4 rounded-xl border border-dashed border-zinc-900/15 p-4 text-center text-sm text-zinc-500 dark:border-white/15">
          No team members yet — invite your first teammate above.
        </p>
      ) : (
        <ul className="mt-4 space-y-2">
          {members.map((member) => (
            <li
              key={member.id}
              className="flex flex-wrap items-center gap-3 rounded-xl border border-zinc-900/10 px-4 py-3 dark:border-white/10"
            >
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-medium text-zinc-900 dark:text-white">
                  {member.email}
                </span>
                <span className="block text-xs text-zinc-500">
                  Invite saved · email pending · invited{" "}
                  {new Date(member.invitedAt).toLocaleDateString()}
                </span>
              </span>
              <span className="rounded-full border border-zinc-400/25 bg-zinc-400/10 px-2.5 py-1 text-xs font-medium text-zinc-700 dark:text-zinc-300">
                {member.role}
              </span>
              <button
                type="button"
                onClick={() => {
                  setMembers(removeTeamMember(member.id));
                  toast(`Removed ${member.email} from your team list`, "info");
                }}
                className="rounded-lg border border-red-400/30 px-3 py-1.5 text-xs font-medium text-red-600 transition hover:bg-red-400/10 dark:text-red-400"
              >
                Remove
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
