
import { neon, type NeonQueryFunction } from "@neondatabase/serverless";
import { OWNER_EMAIL } from "../owner";
import { normalizePlan, PLAN_RANK, type PlanId } from "../features";
import type { PostbeamSession } from "./auth";
import { creditPurchasePriceUsd } from "../xCredits";
import { normalizeBachsAmountUsd } from "./bachsShared";
import { computeGrantExpiry, grantIsActive, resolveEffectivePlan, type PlanSource } from "../planGrant";
import { emailConfigured, sendConnectNudgeEmail, sendWelcomeEmail } from "./email";

export interface MemberRow {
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
  paidPlan: string;
  referralCode: string | null;
  rewardPlan: string | null;
  rewardUntil: string | null;
  grantedPlan: string | null;
  grantUntil: string | null;
  prepaidPlan: string | null;
  prepaidUntil: string | null;
  grantGrantedAt: string | null;
  grantGrantedBy: string | null;
  planSource: PlanSource;
  planUntil: string | null;
  billingPeriod: string;
  subscriptionStatus: string | null;
  subscriptionStartedAt: string | null;
  currentPeriodStart: string | null;
  currentPeriodEnd: string | null;
  cancelAtPeriodEnd: boolean;
  subscriptionCancelledAt: string | null;
  bachsCustomerId: string | null;
  bachsSubscriptionId: string | null;
  billingProvider: string | null;
  subscriptionCurrency: string | null;
  paystackCustomerCode: string | null;
  paystackSubscriptionCode: string | null;
  connectionsResetAt: string | null;
  createdAt: string;
  lastSeenAt: string | null;
}

export interface NoticeRow {
  id: string;
  memberId: string | null;
  title: string;
  body: string;
  createdAt: string;
}

function databaseUrl(): string {
  const clean = (v: string | undefined) =>
    v?.trim().replace(/^["']|["']$/g, "") ?? "";
  return clean(process.env.DATABASE_URL) || clean(process.env.POSTGRES_URL);
}

export function isDatabaseConfigured(): boolean {
  return databaseUrl().length > 0;
}

let cachedSql: NeonQueryFunction<false, false> | null = null;
let tableReady: Promise<void> | null = null;

function getSql(): NeonQueryFunction<false, false> | null {
  const url = databaseUrl();
  if (!url) return null;
  if (!cachedSql) cachedSql = neon(url);
  return cachedSql;
}

async function ensureMembersTable(
  sql: NeonQueryFunction<false, false>,
): Promise<void> {
  if (!tableReady) {
    tableReady = (async () => {
      await sql`
        CREATE TABLE IF NOT EXISTS members (
          id TEXT PRIMARY KEY,
          email TEXT UNIQUE NOT NULL,
          name TEXT NOT NULL DEFAULT '',
          avatar_url TEXT,
          plan TEXT NOT NULL DEFAULT 'free',
          status TEXT NOT NULL DEFAULT 'Active',
          created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
          last_seen_at TIMESTAMPTZ
        )`;
      await sql`ALTER TABLE members ADD COLUMN IF NOT EXISTS role TEXT NOT NULL DEFAULT 'member'`;
      await sql`ALTER TABLE members ADD COLUMN IF NOT EXISTS blocked BOOLEAN NOT NULL DEFAULT false`;
      await sql`ALTER TABLE members ADD COLUMN IF NOT EXISTS block_reason TEXT`;
      await sql`ALTER TABLE members ADD COLUMN IF NOT EXISTS credits NUMERIC NOT NULL DEFAULT 0`;
      await sql`ALTER TABLE members ADD COLUMN IF NOT EXISTS connections_reset_at TIMESTAMPTZ`;
      await sql`ALTER TABLE members ADD COLUMN IF NOT EXISTS referral_code TEXT`;
      await sql`CREATE UNIQUE INDEX IF NOT EXISTS members_referral_code_idx ON members (referral_code) WHERE referral_code IS NOT NULL`;
      await sql`ALTER TABLE members ADD COLUMN IF NOT EXISTS reward_plan TEXT`;
      await sql`ALTER TABLE members ADD COLUMN IF NOT EXISTS reward_until TIMESTAMPTZ`;
      await sql`ALTER TABLE members ADD COLUMN IF NOT EXISTS granted_plan TEXT`;
      await sql`ALTER TABLE members ADD COLUMN IF NOT EXISTS grant_until TIMESTAMPTZ`;
      await sql`ALTER TABLE members ADD COLUMN IF NOT EXISTS grant_granted_at TIMESTAMPTZ`;
      await sql`ALTER TABLE members ADD COLUMN IF NOT EXISTS grant_granted_by TEXT`;
      // Nigeria NGN plan pass: one-time naira payment grants a fixed
      // period (Bachs subscriptions are USD-card only, no NGN renewal).
      await sql`ALTER TABLE members ADD COLUMN IF NOT EXISTS prepaid_plan TEXT`;
      await sql`ALTER TABLE members ADD COLUMN IF NOT EXISTS prepaid_until TIMESTAMPTZ`;
      await sql`ALTER TABLE members ADD COLUMN IF NOT EXISTS welcome_email_sent_at TIMESTAMPTZ`;
      await sql`ALTER TABLE members ADD COLUMN IF NOT EXISTS welcome_email_claimed_at TIMESTAMPTZ`;
      // New-members-only cutoff (2026-12-30): existing rows default to
      // false and are never emailed; only rows inserted after this
      // column exists are explicitly marked eligible at creation.
      await sql`ALTER TABLE members ADD COLUMN IF NOT EXISTS welcome_email_eligible BOOLEAN NOT NULL DEFAULT false`;
      // Connect-nudge email (2026-12-30): same new-members-only cutoff
      // (welcome_email_eligible), sent ~1 day after signup only if the
      // member connected nothing. Claim/sent stamps mirror the welcome.
      await sql`ALTER TABLE members ADD COLUMN IF NOT EXISTS connect_nudge_sent_at TIMESTAMPTZ`;
      await sql`ALTER TABLE members ADD COLUMN IF NOT EXISTS connect_nudge_claimed_at TIMESTAMPTZ`;
      await sql`CREATE INDEX IF NOT EXISTS members_connect_nudge_idx ON members (created_at) WHERE welcome_email_eligible = true AND connect_nudge_sent_at IS NULL`;
      // platform_connections is owned by scheduled.ts; creating it here
      // too (identical schema) lets the nudge check connections safely
      // even before any scheduled-post code has run.
      await sql`
        CREATE TABLE IF NOT EXISTS platform_connections (
          member_id TEXT NOT NULL,
          platform TEXT NOT NULL,
          sealed TEXT NOT NULL,
          account_label TEXT,
          updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
          PRIMARY KEY (member_id, platform)
        )`;
      await sql`
        CREATE TABLE IF NOT EXISTS referrals (
          id TEXT PRIMARY KEY,
          inviter_id TEXT NOT NULL,
          invitee_id TEXT NOT NULL UNIQUE,
          invitee_email TEXT NOT NULL,
          friend_plan TEXT,
          reward_plan TEXT,
          status TEXT NOT NULL DEFAULT 'pending',
          created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
          earned_at TIMESTAMPTZ
        )`;
      await sql`CREATE INDEX IF NOT EXISTS referrals_inviter_idx ON referrals (inviter_id, created_at DESC)`;
      await sql`
        CREATE TABLE IF NOT EXISTS notices (
          id TEXT PRIMARY KEY,
          member_id TEXT,
          title TEXT NOT NULL,
          body TEXT NOT NULL,
          created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
          read_at TIMESTAMPTZ
        )`;
      await sql`
        CREATE TABLE IF NOT EXISTS notice_reads (
          notice_id TEXT NOT NULL,
          member_id TEXT NOT NULL,
          read_at TIMESTAMPTZ NOT NULL DEFAULT now(),
          PRIMARY KEY (notice_id, member_id)
        )`;
      await sql`
        CREATE TABLE IF NOT EXISTS deletion_feedback (
          id TEXT PRIMARY KEY,
          email TEXT NOT NULL,
          reason TEXT NOT NULL,
          detail TEXT NOT NULL DEFAULT '',
          created_at TIMESTAMPTZ NOT NULL DEFAULT now()
        )`;
      await sql`
        CREATE TABLE IF NOT EXISTS support_tickets (
          id TEXT PRIMARY KEY,
          member_id TEXT NOT NULL,
          email TEXT NOT NULL,
          category TEXT NOT NULL DEFAULT 'Other',
          subject TEXT NOT NULL,
          status TEXT NOT NULL DEFAULT 'Open',
          legacy_id TEXT,
          member_unread BOOLEAN NOT NULL DEFAULT false,
          support_unread BOOLEAN NOT NULL DEFAULT true,
          created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
          updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
        )`;
      await sql`CREATE UNIQUE INDEX IF NOT EXISTS support_tickets_legacy_idx ON support_tickets (member_id, legacy_id) WHERE legacy_id IS NOT NULL`;
      await sql`
        CREATE TABLE IF NOT EXISTS support_messages (
          id TEXT PRIMARY KEY,
          ticket_id TEXT NOT NULL REFERENCES support_tickets(id) ON DELETE CASCADE,
          sender TEXT NOT NULL CHECK (sender IN ('member','support')),
          body TEXT NOT NULL,
          created_at TIMESTAMPTZ NOT NULL DEFAULT now()
        )`;
      await sql`CREATE INDEX IF NOT EXISTS support_messages_ticket_idx ON support_messages (ticket_id, created_at)`;
      await sql`ALTER TABLE members ADD COLUMN IF NOT EXISTS bachs_customer_id TEXT`;
      // Paystack Nigeria auto-renew (2026-12-31): provider/currency tell
      // Bachs USD, Bachs regional one-time and Paystack NGN apart; the
      // email token is required by Paystack to disable/enable a sub.
      await sql`ALTER TABLE members ADD COLUMN IF NOT EXISTS billing_provider TEXT`;
      await sql`ALTER TABLE members ADD COLUMN IF NOT EXISTS subscription_currency TEXT`;
      await sql`ALTER TABLE members ADD COLUMN IF NOT EXISTS paystack_customer_code TEXT`;
      await sql`ALTER TABLE members ADD COLUMN IF NOT EXISTS paystack_subscription_code TEXT`;
      await sql`ALTER TABLE members ADD COLUMN IF NOT EXISTS paystack_email_token TEXT`;
      await sql`ALTER TABLE members ADD COLUMN IF NOT EXISTS paystack_plan_code TEXT`;
      await sql`ALTER TABLE members ADD COLUMN IF NOT EXISTS bachs_subscription_id TEXT`;
      await sql`ALTER TABLE members ADD COLUMN IF NOT EXISTS billing_period TEXT NOT NULL DEFAULT 'monthly'`;
      await sql`ALTER TABLE members ADD COLUMN IF NOT EXISTS subscription_status TEXT`;
      await sql`ALTER TABLE members ADD COLUMN IF NOT EXISTS subscription_amount NUMERIC`;
      await sql`ALTER TABLE members ADD COLUMN IF NOT EXISTS current_period_end TIMESTAMPTZ`;
      await sql`ALTER TABLE members ADD COLUMN IF NOT EXISTS subscription_started_at TIMESTAMPTZ`;
      await sql`ALTER TABLE members ADD COLUMN IF NOT EXISTS current_period_start TIMESTAMPTZ`;
      await sql`ALTER TABLE members ADD COLUMN IF NOT EXISTS subscription_cancelled_at TIMESTAMPTZ`;
      await sql`ALTER TABLE members ADD COLUMN IF NOT EXISTS cancel_at_period_end BOOLEAN NOT NULL DEFAULT false`;
      await sql`ALTER TABLE members ADD COLUMN IF NOT EXISTS payments_count INTEGER NOT NULL DEFAULT 0`;
      await sql`ALTER TABLE members ADD COLUMN IF NOT EXISTS intro_used BOOLEAN NOT NULL DEFAULT false`;
      await sql`ALTER TABLE members ADD COLUMN IF NOT EXISTS retention_state TEXT NOT NULL DEFAULT 'none'`;
      await sql`ALTER TABLE members ADD COLUMN IF NOT EXISTS last_cancel_reason TEXT`;
      await sql`ALTER TABLE members ADD COLUMN IF NOT EXISTS last_cancel_at TIMESTAMPTZ`;
      await sql`
        CREATE TABLE IF NOT EXISTS billing_products (
          environment TEXT NOT NULL,
          sku TEXT NOT NULL,
          product_id TEXT NOT NULL,
          created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
          PRIMARY KEY (environment, sku)
        )`;
      await sql`
        CREATE TABLE IF NOT EXISTS billing_events (
          id TEXT PRIMARY KEY,
          type TEXT NOT NULL,
          processed_at TIMESTAMPTZ NOT NULL DEFAULT now()
        )`;
      await sql`
        CREATE TABLE IF NOT EXISTS billing_payments (
          id TEXT PRIMARY KEY,
          member_id TEXT,
          subscription_id TEXT,
          environment TEXT NOT NULL DEFAULT 'sandbox',
          kind TEXT NOT NULL DEFAULT 'invoice',
          status TEXT NOT NULL DEFAULT 'paid',
          amount NUMERIC NOT NULL DEFAULT 0,
          currency TEXT NOT NULL DEFAULT 'USD',
          plan TEXT,
          period TEXT,
          paid_at TIMESTAMPTZ NOT NULL DEFAULT now(),
          created_at TIMESTAMPTZ NOT NULL DEFAULT now()
        )`;
      await sql`CREATE INDEX IF NOT EXISTS billing_payments_member_idx ON billing_payments (member_id, paid_at DESC)`;
      await sql`ALTER TABLE members ADD COLUMN IF NOT EXISTS x_credits INTEGER NOT NULL DEFAULT 0`;
      await sql`ALTER TABLE members ADD COLUMN IF NOT EXISTS x_credits_free_until TIMESTAMPTZ`;
      await sql`
        CREATE TABLE IF NOT EXISTS x_credit_ledger (
          id TEXT PRIMARY KEY,
          member_id TEXT NOT NULL,
          delta INTEGER NOT NULL,
          balance_after INTEGER NOT NULL,
          kind TEXT NOT NULL,
          reference TEXT NOT NULL UNIQUE,
          amount_usd NUMERIC,
          created_at TIMESTAMPTZ NOT NULL DEFAULT now()
        )`;
      await sql`CREATE INDEX IF NOT EXISTS x_credit_ledger_member_idx ON x_credit_ledger (member_id, created_at DESC)`;
      await sql`
        CREATE TABLE IF NOT EXISTS refund_records (
          id TEXT PRIMARY KEY,
          member_id TEXT NOT NULL,
          amount NUMERIC NOT NULL,
          note TEXT NOT NULL DEFAULT '',
          created_at TIMESTAMPTZ NOT NULL DEFAULT now()
        )`;
      // One-time live-launch reset (30 Dec 2026, Pristine's instruction):
      // sandbox test payments had flipped members to paid plans. Once the
      // LIVE Bachs key is in place, reset every non-owner member's paid
      // plan to Free and clear sandbox customer/subscription refs, so a
      // plan only comes back from a real live payment or an Admin grant.
      // Owner stays Pro; Admin grants, referral rewards, accounts,
      // connections and posts are untouched. Marker row makes it run
      // exactly once; gated on the live key so a sandbox deploy can
      // never consume it and sandbox webhooks cannot re-grant after.
      await sql`
        CREATE TABLE IF NOT EXISTS app_migrations (
          id TEXT PRIMARY KEY,
          detail TEXT,
          applied_at TIMESTAMPTZ NOT NULL DEFAULT now()
        )`;
      if ((process.env.BACHS_SECRET_KEY ?? "").trim().startsWith("sk_live_")) {
        const reset = (await sql`
          WITH marker AS (
            INSERT INTO app_migrations (id)
            VALUES ('live-launch-plan-reset-2026-12-30')
            ON CONFLICT (id) DO NOTHING
            RETURNING id
          ), paid AS (
            SELECT count(*)::int AS n FROM members
            WHERE lower(email) <> ${OWNER_EMAIL.toLowerCase()}
              AND plan <> 'free' AND EXISTS (SELECT 1 FROM marker)
          ), cleared AS (
            UPDATE members SET
              plan = 'free',
              billing_period = 'monthly',
              bachs_customer_id = NULL,
              bachs_subscription_id = NULL,
              subscription_status = NULL,
              subscription_amount = NULL,
              current_period_end = NULL,
              subscription_started_at = NULL,
              current_period_start = NULL,
              subscription_cancelled_at = NULL,
              cancel_at_period_end = false,
              payments_count = 0,
              intro_used = false,
              retention_state = 'none'
            WHERE lower(email) <> ${OWNER_EMAIL.toLowerCase()}
              AND EXISTS (SELECT 1 FROM marker)
            RETURNING id
          ), noted AS (
            UPDATE app_migrations
            SET detail = 'paid plans reset: ' || (SELECT n FROM paid)
              || '; members cleared: ' || (SELECT count(*) FROM cleared)
            WHERE id = 'live-launch-plan-reset-2026-12-30'
              AND EXISTS (SELECT 1 FROM marker)
            RETURNING detail
          )
          SELECT (SELECT n FROM paid) AS paid_reset,
                 (SELECT count(*)::int FROM cleared) AS members_cleared,
                 EXISTS (SELECT 1 FROM marker) AS applied`) as Array<Record<string, unknown>>;
        if (reset[0]?.applied) {
          console.info(
            `[postbeam] live-launch plan reset applied: ${reset[0].paid_reset} paid plan(s) reset to Free, ${reset[0].members_cleared} member(s) cleared (owner/grants/rewards preserved)`,
          );
        }
      }
    })().catch((error) => {
      tableReady = null; 
      throw error;
    });
  }
  return tableReady;
}

export interface UpsertMemberResult { ok: boolean; error: string | null }

export function sanitizeDbError(error: unknown): string {
  const msg = error instanceof Error ? error.message : String(error);
  return msg
    .replace(/postgres(?:ql)?:\/\/[^\s"']+/gi, "[database-url]")
    .replace(/password=[^\s&]+/gi, "password=[redacted]")
    .slice(0, 300);
}

export async function upsertMemberDetailed(
  session: PostbeamSession,
): Promise<UpsertMemberResult> {
  const sql = getSql();
  if (!sql) return { ok: false, error: "DATABASE_URL is not set on the server." };
  if (!session?.sub || !session.email) return { ok: false, error: "Session has no Google id/email." };
  const email = session.email.toLowerCase();
  const isOwner = email === OWNER_EMAIL.toLowerCase();
  const planValue: string | null = isOwner ? "professional" : null;
  const insertPlan = isOwner ? "professional" : "free";
  try {
    await ensureMembersTable(sql);
    const updated = (await sql`
      UPDATE members SET
        email = ${email},
        name = CASE WHEN ${session.name ?? ""} <> '' THEN ${session.name ?? ""} ELSE members.name END,
        avatar_url = COALESCE(${session.picture ?? null}, members.avatar_url),
        plan = COALESCE(${planValue}, members.plan),
        last_seen_at = now()
      WHERE id = ${session.sub} OR email = ${email}
      RETURNING id, welcome_email_eligible, welcome_email_sent_at, connect_nudge_sent_at, created_at`) as Array<Record<string, unknown>>;
    if (updated.length === 0) {
      await sql`
        INSERT INTO members (id, email, name, avatar_url, plan, status, last_seen_at, welcome_email_eligible)
        VALUES (${session.sub}, ${email}, ${session.name ?? ""},
          ${session.picture ?? null}, ${insertPlan}, 'Active', now(), true)`;
    }
    // Welcome email: NEW members only. Eligibility is set at first
    // creation above; members who already existed when the eligibility
    // column was added default to false and are never emailed, even
    // after Resend is switched on. Retrying on sign-in (only while an
    // eligible member is still unsent, so no extra query otherwise)
    // lets a post-cutoff joiner who arrived while email setup was
    // pending receive it later; the claim flag keeps it once-only.
    // Fire-and-forget so sign-in never waits on / fails from email.
    const pendingRow = updated.find(
      (row) =>
        row.welcome_email_eligible === true && !row.welcome_email_sent_at,
    );
    if (updated.length === 0 || pendingRow) {
      void sendWelcomeEmailOnce(
        String(pendingRow?.id ?? session.sub),
        email,
      ).catch(() => undefined);
    }
    // Connect nudge retry on sign-in: only for an eligible member at
    // least a day old who has not been nudged yet, so no extra query
    // for anyone else. sendConnectNudgeOnce re-checks connections,
    // blocked state and the claim atomically before sending, and
    // permanently suppresses members who did connect. The scheduler
    // ping covers members who never sign back in.
    const nudgeRow = updated.find((row) => {
      if (row.welcome_email_eligible !== true || row.connect_nudge_sent_at) return false;
      const created = row.created_at instanceof Date
        ? row.created_at.getTime()
        : Date.parse(String(row.created_at ?? ""));
      return Number.isFinite(created) && created <= Date.now() - 24 * 60 * 60 * 1000;
    });
    if (nudgeRow && emailConfigured()) {
      void sendConnectNudgeOnce(String(nudgeRow.id)).catch(() => undefined);
    }
    return { ok: true, error: null };
  } catch (error) {
    const detail = sanitizeDbError(error);
    console.error("[postbeam] upsertMember failed:", detail);
    return { ok: false, error: detail };
  }
}

export async function upsertMember(
  session: PostbeamSession,
): Promise<boolean> {
  return (await upsertMemberDetailed(session)).ok;
}

/**
 * Welcome email, exactly once per member. Claim-first: the conditional
 * UPDATE is the lock, so concurrent sign-ins can never
 * double-send. A claim older than 15 minutes with no sent stamp is
 * reclaimable (crashed sender); Resend's per-member Idempotency-Key
 * covers the crash-after-provider-accept window. Blocked members are
 * never emailed. Members who existed before the new-members-only
 * cutoff (welcome_email_eligible = false, the column default) are
 * never emailed either; only members created after the cutoff are
 * eligible. The owner already existed, so he gets no copy.
 */
export async function sendWelcomeEmailOnce(
  memberId: string,
  email: string,
): Promise<{ sent: boolean; skipped: boolean; error: string | null }> {
  if (!emailConfigured()) return { sent: false, skipped: true, error: "Email provider not configured." };
  const sql = getSql();
  if (!sql) return { sent: false, skipped: true, error: "Database not configured." };
  await ensureMembersTable(sql);
  const claimed = (await sql`
    UPDATE members SET welcome_email_claimed_at = now()
    WHERE id = ${memberId} AND lower(email) = ${email.toLowerCase()}
      AND blocked = false AND welcome_email_eligible = true
      AND welcome_email_sent_at IS NULL
      AND (welcome_email_claimed_at IS NULL
           OR welcome_email_claimed_at < now() - interval '15 minutes')
    RETURNING id`) as unknown[];
  if (claimed.length === 0) return { sent: false, skipped: true, error: null };
  const result = await sendWelcomeEmail(email.toLowerCase(), memberId);
  if (result.ok) {
    await sql`UPDATE members SET welcome_email_sent_at = now(), welcome_email_claimed_at = NULL WHERE id = ${memberId}`;
    return { sent: true, skipped: false, error: null };
  }
  await sql`UPDATE members SET welcome_email_claimed_at = NULL WHERE id = ${memberId}`;
  console.error("[postbeam] welcome email failed:", result.error);
  return { sent: false, skipped: false, error: result.error };
}


/**
 * Connect-nudge email, exactly once per member, ~1 day after signup
 * and only if the member has connected nothing. Same new-members-only
 * cutoff as the welcome email (welcome_email_eligible); existing
 * members are never nudged. Dormant until RESEND_API_KEY is set: no
 * claim is taken while unconfigured, so nobody is skipped. A member
 * who did connect by send time is permanently suppressed (sent stamp
 * set without sending), so they can never be nudged later either.
 * Blocked members are skipped without suppression, so an unblocked
 * member can still be nudged on a later pass.
 */
export async function sendConnectNudgeOnce(
  memberId: string,
): Promise<{ sent: boolean; skipped: boolean; error: string | null }> {
  if (!emailConfigured()) return { sent: false, skipped: true, error: "Email provider not configured." };
  const sql = getSql();
  if (!sql) return { sent: false, skipped: true, error: "Database not configured." };
  await ensureMembersTable(sql);
  // Suppress anyone who connected something by now: stamp as done
  // without sending, in the same due/eligible window.
  await sql`
    UPDATE members SET connect_nudge_sent_at = now(), connect_nudge_claimed_at = NULL
    WHERE id = ${memberId}
      AND welcome_email_eligible = true AND connect_nudge_sent_at IS NULL
      AND created_at <= now() - interval '1 day'
      AND EXISTS (SELECT 1 FROM platform_connections pc WHERE pc.member_id = members.id)`;
  const claimed = (await sql`
    UPDATE members SET connect_nudge_claimed_at = now()
    WHERE id = ${memberId}
      AND blocked = false AND welcome_email_eligible = true
      AND connect_nudge_sent_at IS NULL
      AND created_at <= now() - interval '1 day'
      AND (connect_nudge_claimed_at IS NULL
           OR connect_nudge_claimed_at < now() - interval '15 minutes')
      AND NOT EXISTS (SELECT 1 FROM platform_connections pc WHERE pc.member_id = members.id)
    RETURNING id, email, name`) as Array<Record<string, unknown>>;
  if (claimed.length === 0) return { sent: false, skipped: true, error: null };
  const row = claimed[0];
  const result = await sendConnectNudgeEmail(
    String(row.email).toLowerCase(),
    memberId,
    typeof row.name === "string" ? row.name : null,
  );
  if (result.ok) {
    await sql`UPDATE members SET connect_nudge_sent_at = now(), connect_nudge_claimed_at = NULL WHERE id = ${memberId}`;
    return { sent: true, skipped: false, error: null };
  }
  await sql`UPDATE members SET connect_nudge_claimed_at = NULL WHERE id = ${memberId}`;
  console.error("[postbeam] connect nudge email failed:", result.error);
  return { sent: false, skipped: false, error: result.error };
}

let lastConnectNudgeRunAt = 0;

/**
 * Batch pass for members who never sign back in, piggybacking the
 * existing scheduler ping (no new polling). Cheap by design: returns
 * instantly with no DB query while email is unconfigured, throttles
 * to at most one run per hour per warm instance, uses the partial
 * index on eligible unsent members, and caps each batch. The claim
 * in sendConnectNudgeOnce keeps concurrent passes exactly-once.
 */
export async function processConnectNudges(
  limit = 20,
): Promise<{ sent: number; skipped: number; configured: boolean }> {
  if (!emailConfigured()) return { sent: 0, skipped: 0, configured: false };
  const now = Date.now();
  if (now - lastConnectNudgeRunAt < 60 * 60 * 1000) {
    return { sent: 0, skipped: 0, configured: true };
  }
  lastConnectNudgeRunAt = now;
  const sql = getSql();
  if (!sql) return { sent: 0, skipped: 0, configured: true };
  await ensureMembersTable(sql);
  const candidates = (await sql`
    SELECT id FROM members
    WHERE welcome_email_eligible = true AND blocked = false
      AND connect_nudge_sent_at IS NULL
      AND created_at <= now() - interval '1 day'
      AND NOT EXISTS (SELECT 1 FROM platform_connections pc WHERE pc.member_id = members.id)
    ORDER BY created_at ASC
    LIMIT ${Math.max(1, Math.min(limit, 50))}`) as Array<Record<string, unknown>>;
  let sent = 0;
  let skipped = 0;
  for (const row of candidates) {
    const result = await sendConnectNudgeOnce(String(row.id)).catch(() => null);
    if (result?.sent) sent++;
    else skipped++;
  }
  return { sent, skipped, configured: true };
}

export function effectivePlanDetailsOf(row: {
  plan?: unknown; reward_plan?: unknown; reward_until?: unknown;
  rewardPlan?: unknown; rewardUntil?: unknown;
  granted_plan?: unknown; grant_until?: unknown;
  grantedPlan?: unknown; grantUntil?: unknown;
  prepaid_plan?: unknown; prepaid_until?: unknown;
  prepaidPlan?: unknown; prepaidUntil?: unknown; email?: unknown;
}): { plan: PlanId; source: PlanSource; until: string | null } {
  const resolved = resolveEffectivePlan({
    paidPlan: row.plan,
    rewardPlan: row.reward_plan ?? row.rewardPlan,
    rewardUntil: row.reward_until ?? row.rewardUntil,
    grantedPlan: row.granted_plan ?? row.grantedPlan,
    grantUntil: row.grant_until ?? row.grantUntil,
    prepaidPlan: row.prepaid_plan ?? row.prepaidPlan,
    prepaidUntil: row.prepaid_until ?? row.prepaidUntil,
    isOwner: String(row.email ?? "").toLowerCase() === OWNER_EMAIL.toLowerCase(),
  });
  return { plan: resolved.plan as PlanId, source: resolved.source, until: resolved.until };
}

export function effectivePlanOf(row: Parameters<typeof effectivePlanDetailsOf>[0]): PlanId {
  return effectivePlanDetailsOf(row).plan;
}

export async function listMembers(): Promise<MemberRow[]> {
  const sql = getSql();
  if (!sql) return [];
  await ensureMembersTable(sql);
  const rows = (await sql`
    SELECT id, email, name, avatar_url, plan, status, role, blocked, block_reason, credits, x_credits, referral_code, reward_plan, reward_until, granted_plan, grant_until, grant_granted_at, grant_granted_by, prepaid_plan, prepaid_until, connections_reset_at, created_at, last_seen_at, billing_period, subscription_status, subscription_started_at, current_period_start, current_period_end, cancel_at_period_end, subscription_cancelled_at, bachs_customer_id, bachs_subscription_id, billing_provider, subscription_currency, paystack_customer_code, paystack_subscription_code
    FROM members
    ORDER BY created_at DESC`) as Array<Record<string, unknown>>;
  return rows.map(mapMember);
}

export async function deleteMember(id: string, email: string): Promise<boolean> {
  const sql = getSql();
  if (!sql) return false;
  try {
    await ensureMembersTable(sql);
    await sql`DELETE FROM members WHERE id = ${id} OR email = ${email.toLowerCase()}`;
    return true;
  } catch {
    return false;
  }
}

function mapMember(row: Record<string, unknown>): MemberRow {
  const iso = (v: unknown) => v instanceof Date ? v.toISOString() : v ? String(v) : null;
  return {
    id: String(row.id), email: String(row.email), name: String(row.name ?? ""),
    avatarUrl: row.avatar_url ? String(row.avatar_url) : null,
    plan: effectivePlanOf(row),
    paidPlan: String(row.plan ?? "free"),
    referralCode: row.referral_code ? String(row.referral_code) : null,
    rewardPlan: row.reward_plan ? String(row.reward_plan) : null,
    rewardUntil: row.reward_until instanceof Date ? row.reward_until.toISOString() : row.reward_until ? String(row.reward_until) : null,
    grantedPlan: row.granted_plan ? String(row.granted_plan) : null,
    grantUntil: iso(row.grant_until),
    grantGrantedAt: iso(row.grant_granted_at),
    grantGrantedBy: row.grant_granted_by ? String(row.grant_granted_by) : null,
    prepaidPlan: row.prepaid_plan ? String(row.prepaid_plan) : null,
    prepaidUntil: iso(row.prepaid_until),
    planSource: effectivePlanDetailsOf(row).source,
    planUntil: effectivePlanDetailsOf(row).until,
    billingPeriod: row.billing_period === "yearly" ? "yearly" : "monthly",
    subscriptionStatus: row.subscription_status ? String(row.subscription_status) : null,
    subscriptionStartedAt: iso(row.subscription_started_at),
    currentPeriodStart: iso(row.current_period_start),
    currentPeriodEnd: iso(row.current_period_end),
    cancelAtPeriodEnd: Boolean(row.cancel_at_period_end),
    subscriptionCancelledAt: iso(row.subscription_cancelled_at),
    bachsCustomerId: row.bachs_customer_id ? String(row.bachs_customer_id) : null,
    bachsSubscriptionId: row.bachs_subscription_id ? String(row.bachs_subscription_id) : null,
    billingProvider: row.billing_provider ? String(row.billing_provider) : null,
    subscriptionCurrency: row.subscription_currency ? String(row.subscription_currency) : null,
    paystackCustomerCode: row.paystack_customer_code ? String(row.paystack_customer_code) : null,
    paystackSubscriptionCode: row.paystack_subscription_code ? String(row.paystack_subscription_code) : null,
    status: row.blocked ? "Blocked" : String(row.status ?? "Active"),
    role: row.role === "admin" ? "admin" : "member",
    blocked: Boolean(row.blocked),
    blockReason: row.block_reason ? String(row.block_reason) : null,
    credits: Number(row.credits ?? 0),
    xCredits: Number(row.x_credits ?? 0),
    connectionsResetAt: iso(row.connections_reset_at),
    createdAt: iso(row.created_at) ?? "", lastSeenAt: iso(row.last_seen_at),
  };
}

export async function getMemberById(id: string): Promise<MemberRow | null> {
  const sql = getSql(); if (!sql) return null;
  await ensureMembersTable(sql);
  const rows = (await sql`SELECT id, email, name, avatar_url, plan, status, role, blocked, block_reason, credits, x_credits, referral_code, reward_plan, reward_until, granted_plan, grant_until, grant_granted_at, grant_granted_by, prepaid_plan, prepaid_until, connections_reset_at, created_at, last_seen_at, billing_period, subscription_status, subscription_started_at, current_period_start, current_period_end, cancel_at_period_end, subscription_cancelled_at, bachs_customer_id, bachs_subscription_id, billing_provider, subscription_currency, paystack_customer_code, paystack_subscription_code FROM members WHERE id = ${id} LIMIT 1`) as Array<Record<string, unknown>>;
  return rows[0] ? mapMember(rows[0]) : null;
}

export async function getMemberForSession(session: PostbeamSession): Promise<MemberRow | null> {
  const sql = getSql(); if (!sql) return null;
  await ensureMembersTable(sql);
  const rows = (await sql`SELECT id, email, name, avatar_url, plan, status, role, blocked, block_reason, credits, x_credits, referral_code, reward_plan, reward_until, granted_plan, grant_until, grant_granted_at, grant_granted_by, prepaid_plan, prepaid_until, connections_reset_at, created_at, last_seen_at, billing_period, subscription_status, subscription_started_at, current_period_start, current_period_end, cancel_at_period_end, subscription_cancelled_at, bachs_customer_id, bachs_subscription_id, billing_provider, subscription_currency, paystack_customer_code, paystack_subscription_code FROM members WHERE id = ${session.sub} OR email = ${session.email.toLowerCase()} LIMIT 1`) as Array<Record<string, unknown>>;
  return rows[0] ? mapMember(rows[0]) : null;
}

export async function isAdminSession(session: PostbeamSession | null, ownerEmail = OWNER_EMAIL): Promise<boolean> {
  if (!session) return false;
  if (session.email.toLowerCase() === ownerEmail.toLowerCase()) return true;
  const member = await getMemberForSession(session).catch(() => null);
  return member?.role === "admin" && !member.blocked;
}

export type MemberAction =
  | "set-plan" | "block" | "unblock" | "delete" | "grant-admin"
  | "revoke-admin" | "reset-connections" | "send-notice"
  | "adjust-x-credits" | "refund-record" | "remove-plan-grant";

export async function applyMemberAction(
  memberId: string | null, action: MemberAction, value: Record<string, unknown>,
  actorEmail?: string | null,
): Promise<{ ok: boolean; error: string | null }> {
  const sql = getSql();
  if (!sql) return { ok: false, error: "DATABASE_URL is not set on the server." };
  try {
    await ensureMembersTable(sql);
    if (action === "send-notice" && !memberId) {
      await sql`INSERT INTO notices (id, member_id, title, body) VALUES (${crypto.randomUUID()}, NULL, ${String(value.title ?? "Notice")}, ${String(value.body ?? "")})`;
      return { ok: true, error: null };
    }
    if (!memberId) return { ok: false, error: "memberId is required." };
    const target = await getMemberById(memberId);
    if (!target) return { ok: false, error: "Member not found." };
    if (target.email.toLowerCase() === OWNER_EMAIL.toLowerCase()) {
      return { ok: false, error: "The owner account cannot be changed here." };
    }
    switch (action) {
      case "set-plan": {
        // Owner plan grant: a layer above the paid/referral plan with an
        // optional duration. It never overwrites members.plan (the Bachs
        // paid plan), so expiry falls back automatically on read.
        const plan = String(value.plan ?? "");
        if (!["free", "basic", "creator", "professional"].includes(plan)) return { ok: false, error: "Unknown plan." };
        if (plan === "free") {
          await sql`UPDATE members SET granted_plan = NULL, grant_until = NULL, grant_granted_at = NULL, grant_granted_by = NULL WHERE id = ${memberId}`;
          break;
        }
        const paid = normalizePlan(target.paidPlan);
        if (PLAN_RANK[plan as PlanId] < PLAN_RANK[paid]) {
          return { ok: false, error: `They already pay for a higher plan (${paid}). A grant cannot lower them below their paid plan — remove the grant or pick a higher plan.` };
        }
        const extending = value.extend === true;
        if (extending && grantIsActive(target.grantedPlan, target.grantUntil) && !target.grantUntil) {
          return { ok: false, error: "Their current grant has no expiry, so there is nothing to extend." };
        }
        const expiry = computeGrantExpiry({
          permanent: value.permanent,
          durationDays: value.durationDays,
          expiresAt: value.expiresAt,
          extendFrom: extending ? target.grantUntil : null,
        });
        if (!expiry.ok) return { ok: false, error: expiry.error };
        await sql`
          UPDATE members SET granted_plan = ${plan}, grant_until = ${expiry.until},
            grant_granted_at = now(), grant_granted_by = ${actorEmail?.toLowerCase() ?? OWNER_EMAIL.toLowerCase()}
          WHERE id = ${memberId}`;
        break;
      }
      case "remove-plan-grant":
        await sql`UPDATE members SET granted_plan = NULL, grant_until = NULL, grant_granted_at = NULL, grant_granted_by = NULL WHERE id = ${memberId}`;
        break;
      case "block":
        await sql`UPDATE members SET blocked = true, block_reason = ${String(value.reason ?? "") || null}, status = 'Blocked' WHERE id = ${memberId}`; break;
      case "unblock":
        await sql`UPDATE members SET blocked = false, block_reason = NULL, status = 'Active' WHERE id = ${memberId}`; break;
      case "delete":
        await sql`DELETE FROM notice_reads WHERE member_id = ${memberId}`;
        await sql`DELETE FROM notices WHERE member_id = ${memberId}`;
        await sql`DELETE FROM members WHERE id = ${memberId}`; break;
      case "grant-admin":
        await sql`UPDATE members SET role = 'admin' WHERE id = ${memberId}`; break;
      case "revoke-admin":
        await sql`UPDATE members SET role = 'member' WHERE id = ${memberId}`; break;
      case "reset-connections":
        await sql`UPDATE members SET connections_reset_at = now() WHERE id = ${memberId}`; break;
      case "send-notice":
        await sql`INSERT INTO notices (id, member_id, title, body) VALUES (${crypto.randomUUID()}, ${memberId}, ${String(value.title ?? "Notice")}, ${String(value.body ?? "")})`; break;
      case "adjust-x-credits": {
        const amount = Number(value.amount);
        if (!Number.isInteger(amount) || amount === 0) return { ok: false, error: "Enter a whole number of X credits, e.g. 100 to add or -50 to remove." };
        const reference = `admin-x-credit-${memberId}-${crypto.randomUUID()}`;
        const rows = (await sql`
          WITH locked AS MATERIALIZED (
            SELECT pg_advisory_xact_lock(hashtextextended(${memberId}, 0)) AS ok
          ), updated AS (
            UPDATE members SET x_credits = x_credits + ${amount}
            WHERE id = ${memberId} AND x_credits + ${amount} >= 0
              AND EXISTS (SELECT 1 FROM locked)
            RETURNING x_credits
          ), logged AS (
            INSERT INTO x_credit_ledger (id, member_id, delta, balance_after, kind, reference)
            SELECT ${crypto.randomUUID()}, ${memberId}, ${amount}, x_credits, 'admin_adjustment', ${reference}
            FROM updated RETURNING id
          ) SELECT x_credits FROM updated WHERE EXISTS (SELECT 1 FROM logged)`) as unknown[];
        if (rows.length === 0) return { ok: false, error: "That would take their X credit balance below zero." };
        break;
      }
      case "refund-record": {
        const amount = Number(value.amount);
        if (!Number.isFinite(amount) || amount <= 0) return { ok: false, error: "Enter a refund amount." };
        await sql`INSERT INTO refund_records (id, member_id, amount, note) VALUES (${crypto.randomUUID()}, ${memberId}, ${amount}, ${String(value.note ?? "")})`;
        await sql`UPDATE members SET credits = credits + ${amount} WHERE id = ${memberId}`; break;
      }
    }
    return { ok: true, error: null };
  } catch (error) {
    return { ok: false, error: sanitizeDbError(error) };
  }
}

export async function listUnreadNotices(memberId: string): Promise<NoticeRow[]> {
  const sql = getSql(); if (!sql) return [];
  await ensureMembersTable(sql);
  const rows = (await sql`
    SELECT n.id, n.member_id, n.title, n.body, n.created_at FROM notices n
    LEFT JOIN notice_reads r ON r.notice_id = n.id AND r.member_id = ${memberId}
    WHERE (n.member_id = ${memberId} OR n.member_id IS NULL) AND r.notice_id IS NULL
    ORDER BY n.created_at DESC LIMIT 20`) as Array<Record<string, unknown>>;
  return rows.map((r) => ({
    id: String(r.id), memberId: r.member_id ? String(r.member_id) : null,
    title: String(r.title), body: String(r.body),
    createdAt: r.created_at instanceof Date ? r.created_at.toISOString() : String(r.created_at ?? ""),
  }));
}

export async function markNoticeRead(memberId: string, noticeId: string): Promise<boolean> {
  const sql = getSql(); if (!sql) return false;
  await ensureMembersTable(sql);
  await sql`INSERT INTO notice_reads (notice_id, member_id) VALUES (${noticeId}, ${memberId}) ON CONFLICT DO NOTHING`;
  await sql`UPDATE notices SET read_at = now() WHERE id = ${noticeId} AND member_id = ${memberId}`;
  return true;
}

export interface DeletionFeedbackRow {
  email: string;
  reason: string;
  detail: string;
  createdAt: string;
}

export interface DeletionFeedbackSummary {
  total: number;
  counts: Array<{ reason: string; count: number }>;
  recent: DeletionFeedbackRow[];
}

export async function recordDeletionFeedback(
  email: string,
  reason: string,
  detail: string,
): Promise<boolean> {
  const sql = getSql();
  if (!sql) return false;
  try {
    await ensureMembersTable(sql);
    await sql`
      INSERT INTO deletion_feedback (id, email, reason, detail)
      VALUES (${crypto.randomUUID()}, ${email.toLowerCase()}, ${reason}, ${detail})`;
    return true;
  } catch (error) {
    console.error("[postbeam] recordDeletionFeedback failed:", sanitizeDbError(error));
    return false;
  }
}

export async function getDeletionFeedbackSummary(): Promise<DeletionFeedbackSummary> {
  const sql = getSql();
  if (!sql) return { total: 0, counts: [], recent: [] };
  await ensureMembersTable(sql);
  const countRows = (await sql`
    SELECT reason, COUNT(*)::int AS count
    FROM deletion_feedback
    GROUP BY reason
    ORDER BY count DESC, reason ASC`) as Array<Record<string, unknown>>;
  const recentRows = (await sql`
    SELECT email, reason, detail, created_at
    FROM deletion_feedback
    ORDER BY created_at DESC
    LIMIT 10`) as Array<Record<string, unknown>>;
  const counts = countRows.map((row) => ({
    reason: String(row.reason ?? "Other"),
    count: Number(row.count ?? 0),
  }));
  return {
    total: counts.reduce((sum, row) => sum + row.count, 0),
    counts,
    recent: recentRows.map((row) => ({
      email: String(row.email ?? ""),
      reason: String(row.reason ?? "Other"),
      detail: String(row.detail ?? ""),
      createdAt:
        row.created_at instanceof Date
          ? row.created_at.toISOString()
          : String(row.created_at ?? ""),
    })),
  };
}

export type SupportTicketStatus = "Open" | "Answered" | "Closed";

export interface SupportMessageRow {
  id: string;
  ticketId: string;
  sender: "member" | "support";
  body: string;
  createdAt: string;
}

export interface SupportTicketRow {
  id: string;
  memberId: string;
  email: string;
  memberName: string;
  category: string;
  subject: string;
  status: SupportTicketStatus;
  memberUnread: boolean;
  supportUnread: boolean;
  createdAt: string;
  updatedAt: string;
  messages: SupportMessageRow[];
}

function isoValue(v: unknown): string {
  return v instanceof Date ? v.toISOString() : v ? String(v) : "";
}

function mapSupportTicket(row: Record<string, unknown>): SupportTicketRow {
  const status = String(row.status ?? "Open");
  return {
    id: String(row.id),
    memberId: String(row.member_id),
    email: String(row.email ?? ""),
    memberName: String(row.member_name ?? ""),
    category: String(row.category ?? "Other"),
    subject: String(row.subject ?? ""),
    status: status === "Answered" || status === "Closed" ? status : "Open",
    memberUnread: Boolean(row.member_unread),
    supportUnread: Boolean(row.support_unread),
    createdAt: isoValue(row.created_at),
    updatedAt: isoValue(row.updated_at),
    messages: [],
  };
}

async function attachSupportMessages(
  sql: NeonQueryFunction<false, false>,
  tickets: SupportTicketRow[],
): Promise<SupportTicketRow[]> {
  if (tickets.length === 0) return tickets;
  const ids = tickets.map((t) => t.id);
  const rows = (await sql.query(
    `SELECT id, ticket_id, sender, body, created_at FROM support_messages
     WHERE ticket_id = ANY($1::text[]) ORDER BY created_at ASC`,
    [ids],
  )) as Array<Record<string, unknown>>;
  const byTicket = new Map(tickets.map((t) => [t.id, t]));
  for (const row of rows) {
    byTicket.get(String(row.ticket_id))?.messages.push({
      id: String(row.id),
      ticketId: String(row.ticket_id),
      sender: row.sender === "support" ? "support" : "member",
      body: String(row.body ?? ""),
      createdAt: isoValue(row.created_at),
    });
  }
  return tickets;
}

const SUPPORT_TICKET_SELECT = `
  SELECT t.id, t.member_id, t.email, COALESCE(m.name, '') AS member_name,
    t.category, t.subject, t.status, t.member_unread, t.support_unread,
    t.created_at, t.updated_at
  FROM support_tickets t
  LEFT JOIN members m ON m.id = t.member_id`;

export async function createSupportTicket(input: {
  memberId: string;
  email: string;
  category: string;
  subject: string;
  message: string;
  legacyId?: string | null;
  status?: SupportTicketStatus;
  createdAt?: string | null;
  replies?: Array<{ body: string; at?: string; from?: string }>;
}): Promise<SupportTicketRow> {
  const sql = getSql();
  if (!sql) throw new Error("DATABASE_URL is not set on the server.");
  await ensureMembersTable(sql);
  if (input.legacyId) {
    const existing = await getSupportTicketByLegacy(input.memberId, input.legacyId);
    if (existing) return existing;
  }
  let ticketId = "";
  for (let attempt = 0; attempt < 20 && !ticketId; attempt++) {
    const candidate = `PB-${Math.floor(1000 + Math.random() * 9000)}`;
    const rows = (await sql`
      INSERT INTO support_tickets
        (id, member_id, email, category, subject, status, legacy_id,
         member_unread, support_unread, created_at, updated_at)
      VALUES (${candidate}, ${input.memberId}, ${input.email.toLowerCase()},
        ${input.category}, ${input.subject}, ${input.status ?? "Open"},
        ${input.legacyId ?? null}, false, true,
        COALESCE(${input.createdAt ?? null}::timestamptz, now()),
        COALESCE(${input.createdAt ?? null}::timestamptz, now()))
      ON CONFLICT (id) DO NOTHING
      RETURNING id`) as unknown[];
    if (rows.length > 0) ticketId = candidate;
  }
  if (!ticketId) throw new Error("Could not create a ticket number. Please try again.");
  await sql`
    INSERT INTO support_messages (id, ticket_id, sender, body, created_at)
    VALUES (${crypto.randomUUID()}, ${ticketId}, 'member', ${input.message},
      COALESCE(${input.createdAt ?? null}::timestamptz, now()))`;
  for (const reply of input.replies ?? []) {
    if (!reply.body?.trim()) continue;
    await sql`
      INSERT INTO support_messages (id, ticket_id, sender, body, created_at)
      VALUES (${crypto.randomUUID()}, ${ticketId},
        ${reply.from === "owner" || reply.from === "support" ? "support" : "member"},
        ${reply.body.trim()},
        COALESCE(${reply.at ?? null}::timestamptz, now()))`;
  }
  const ticket = await getSupportTicket(ticketId);
  if (!ticket) throw new Error("Ticket was created but could not be loaded.");
  return ticket;
}

async function getSupportTicketByLegacy(
  memberId: string,
  legacyId: string,
): Promise<SupportTicketRow | null> {
  const sql = getSql();
  if (!sql) return null;
  await ensureMembersTable(sql);
  const rows = (await sql.query(
    `${SUPPORT_TICKET_SELECT} WHERE t.member_id = $1 AND t.legacy_id = $2 LIMIT 1`,
    [memberId, legacyId],
  )) as Array<Record<string, unknown>>;
  if (!rows[0]) return null;
  return (await attachSupportMessages(sql, [mapSupportTicket(rows[0])]))[0];
}

export async function listSupportTicketsForMember(
  memberId: string,
  email: string,
): Promise<SupportTicketRow[]> {
  const sql = getSql();
  if (!sql) return [];
  await ensureMembersTable(sql);
  const rows = (await sql.query(
    `${SUPPORT_TICKET_SELECT}
     WHERE t.member_id = $1 OR lower(t.email) = $2
     ORDER BY t.updated_at DESC LIMIT 200`,
    [memberId, email.toLowerCase()],
  )) as Array<Record<string, unknown>>;
  return attachSupportMessages(sql, rows.map(mapSupportTicket));
}

export async function listAllSupportTickets(): Promise<SupportTicketRow[]> {
  const sql = getSql();
  if (!sql) return [];
  await ensureMembersTable(sql);
  const rows = (await sql.query(
    `${SUPPORT_TICKET_SELECT} ORDER BY t.updated_at DESC LIMIT 500`,
  )) as Array<Record<string, unknown>>;
  return attachSupportMessages(sql, rows.map(mapSupportTicket));
}

export async function getSupportTicket(id: string): Promise<SupportTicketRow | null> {
  const sql = getSql();
  if (!sql) return null;
  await ensureMembersTable(sql);
  const rows = (await sql.query(
    `${SUPPORT_TICKET_SELECT} WHERE t.id = $1 LIMIT 1`,
    [id],
  )) as Array<Record<string, unknown>>;
  if (!rows[0]) return null;
  return (await attachSupportMessages(sql, [mapSupportTicket(rows[0])]))[0];
}

export async function addSupportMessage(
  ticketId: string,
  sender: "member" | "support",
  body: string,
): Promise<SupportTicketRow | null> {
  const sql = getSql();
  if (!sql) return null;
  await ensureMembersTable(sql);
  await sql`
    INSERT INTO support_messages (id, ticket_id, sender, body)
    VALUES (${crypto.randomUUID()}, ${ticketId}, ${sender}, ${body})`;
  if (sender === "support") {
    await sql`
      UPDATE support_tickets
      SET status = 'Answered', member_unread = true, support_unread = false,
          updated_at = now()
      WHERE id = ${ticketId}`;
  } else {
    await sql`
      UPDATE support_tickets
      SET status = 'Open', member_unread = false, support_unread = true,
          updated_at = now()
      WHERE id = ${ticketId}`;
  }
  return getSupportTicket(ticketId);
}

export async function setSupportTicketStatus(
  ticketId: string,
  status: SupportTicketStatus,
): Promise<SupportTicketRow | null> {
  const sql = getSql();
  if (!sql) return null;
  await ensureMembersTable(sql);
  await sql`
    UPDATE support_tickets SET status = ${status}, updated_at = now()
    WHERE id = ${ticketId}`;
  return getSupportTicket(ticketId);
}

export async function markSupportTicketRead(
  ticketId: string,
  viewer: "member" | "support",
): Promise<void> {
  const sql = getSql();
  if (!sql) return;
  await ensureMembersTable(sql);
  if (viewer === "support") {
    await sql`UPDATE support_tickets SET support_unread = false WHERE id = ${ticketId}`;
  } else {
    await sql`UPDATE support_tickets SET member_unread = false WHERE id = ${ticketId}`;
  }
}

// ---------------------------------------------------------------------------
// Bachs billing state. members.plan stays the single source of truth for
// plan-gating; these columns/tables mirror the Bachs subscription and the
// real payment history behind it. No mock data: rows only appear from
// verified webhooks.
// ---------------------------------------------------------------------------

export interface BillingState {
  memberId: string;
  email: string;
  plan: string;
  period: string;
  bachsCustomerId: string | null;
  bachsSubscriptionId: string | null;
  billingProvider: string | null;
  subscriptionCurrency: string | null;
  paystackCustomerCode: string | null;
  paystackSubscriptionCode: string | null;
  paystackEmailToken: string | null;
  paystackPlanCode: string | null;
  subscriptionStatus: string | null;
  subscriptionAmount: number | null;
  currentPeriodEnd: string | null;
  subscriptionStartedAt: string | null;
  currentPeriodStart: string | null;
  subscriptionCancelledAt: string | null;
  cancelAtPeriodEnd: boolean;
  paymentsCount: number;
  introUsed: boolean;
  retentionState: string;
  prepaidPlan: string | null;
  prepaidUntil: string | null;
}

const BILLING_SELECT = `
  SELECT id, email, plan, billing_period, bachs_customer_id,
    bachs_subscription_id, billing_provider, subscription_currency,
    paystack_customer_code, paystack_subscription_code, paystack_email_token,
    paystack_plan_code, subscription_status, subscription_amount,
    current_period_end, subscription_started_at, current_period_start,
    subscription_cancelled_at, cancel_at_period_end, payments_count, intro_used,
    retention_state, prepaid_plan, prepaid_until
  FROM members`;

function mapBillingState(row: Record<string, unknown>): BillingState {
  return {
    memberId: String(row.id),
    email: String(row.email ?? ""),
    plan: String(row.plan ?? "free"),
    period: row.billing_period === "yearly" ? "yearly" : "monthly",
    bachsCustomerId: row.bachs_customer_id ? String(row.bachs_customer_id) : null,
    bachsSubscriptionId: row.bachs_subscription_id
      ? String(row.bachs_subscription_id)
      : null,
    billingProvider: row.billing_provider ? String(row.billing_provider) : null,
    subscriptionCurrency: row.subscription_currency ? String(row.subscription_currency) : null,
    paystackCustomerCode: row.paystack_customer_code ? String(row.paystack_customer_code) : null,
    paystackSubscriptionCode: row.paystack_subscription_code ? String(row.paystack_subscription_code) : null,
    paystackEmailToken: row.paystack_email_token ? String(row.paystack_email_token) : null,
    paystackPlanCode: row.paystack_plan_code ? String(row.paystack_plan_code) : null,
    subscriptionStatus: row.subscription_status
      ? String(row.subscription_status)
      : null,
    subscriptionAmount:
      row.subscription_amount === null || row.subscription_amount === undefined
        ? null
        : Number(row.subscription_amount),
    currentPeriodEnd: isoValue(row.current_period_end) || null,
    subscriptionStartedAt: isoValue(row.subscription_started_at) || null,
    currentPeriodStart: isoValue(row.current_period_start) || null,
    subscriptionCancelledAt: isoValue(row.subscription_cancelled_at) || null,
    cancelAtPeriodEnd: Boolean(row.cancel_at_period_end),
    paymentsCount: Number(row.payments_count ?? 0),
    introUsed: Boolean(row.intro_used),
    retentionState: String(row.retention_state ?? "none"),
    prepaidPlan: row.prepaid_plan ? String(row.prepaid_plan) : null,
    prepaidUntil: isoValue(row.prepaid_until) || null,
  };
}

export async function getBillingStateForSession(
  session: PostbeamSession,
): Promise<BillingState | null> {
  const sql = getSql();
  if (!sql) return null;
  await ensureMembersTable(sql);
  const rows = (await sql.query(
    `${BILLING_SELECT} WHERE id = $1 OR email = $2 LIMIT 1`,
    [session.sub, session.email.toLowerCase()],
  )) as Array<Record<string, unknown>>;
  return rows[0] ? mapBillingState(rows[0]) : null;
}

export async function getBillingStateByMemberId(
  memberId: string,
): Promise<BillingState | null> {
  const sql = getSql();
  if (!sql) return null;
  await ensureMembersTable(sql);
  const rows = (await sql.query(`${BILLING_SELECT} WHERE id = $1 LIMIT 1`, [
    memberId,
  ])) as Array<Record<string, unknown>>;
  return rows[0] ? mapBillingState(rows[0]) : null;
}

/** Find the member a Bachs event belongs to, by any identifier we stored. */
export async function findBillingMember(input: {
  memberId?: string | null;
  subscriptionId?: string | null;
  customerId?: string | null;
  email?: string | null;
  paystackSubscriptionCode?: string | null;
  paystackCustomerCode?: string | null;
}): Promise<BillingState | null> {
  const sql = getSql();
  if (!sql) return null;
  await ensureMembersTable(sql);
  const rows = (await sql.query(
    `${BILLING_SELECT}
     WHERE ($1::text IS NOT NULL AND id = $1)
        OR ($2::text IS NOT NULL AND bachs_subscription_id = $2)
        OR ($3::text IS NOT NULL AND bachs_customer_id = $3)
        OR ($4::text IS NOT NULL AND email = $4)
        OR ($5::text IS NOT NULL AND paystack_subscription_code = $5)
        OR ($6::text IS NOT NULL AND paystack_customer_code = $6)
     ORDER BY CASE WHEN id = $1 THEN 0
                   WHEN paystack_subscription_code = $5 THEN 1
                   WHEN bachs_subscription_id = $2 THEN 2
                   WHEN paystack_customer_code = $6 THEN 3
                   WHEN bachs_customer_id = $3 THEN 4 ELSE 5 END
     LIMIT 1`,
    [
      input.memberId ?? null,
      input.subscriptionId ?? null,
      input.customerId ?? null,
      input.email ? input.email.toLowerCase() : null,
      input.paystackSubscriptionCode ?? null,
      input.paystackCustomerCode ?? null,
    ],
  )) as Array<Record<string, unknown>>;
  return rows[0] ? mapBillingState(rows[0]) : null;
}

export interface BillingStateUpdate {
  plan?: string;
  period?: string;
  bachsCustomerId?: string | null;
  bachsSubscriptionId?: string | null;
  billingProvider?: string | null;
  subscriptionCurrency?: string | null;
  paystackCustomerCode?: string | null;
  paystackSubscriptionCode?: string | null;
  paystackEmailToken?: string | null;
  paystackPlanCode?: string | null;
  subscriptionStatus?: string | null;
  subscriptionAmount?: number | null;
  currentPeriodEnd?: string | null;
  subscriptionStartedAt?: string | null;
  currentPeriodStart?: string | null;
  subscriptionCancelledAt?: string | null;
  cancelAtPeriodEnd?: boolean;
  introUsed?: boolean;
  retentionState?: string;
}

export async function updateBillingState(
  memberId: string,
  update: BillingStateUpdate,
): Promise<void> {
  const sql = getSql();
  if (!sql) throw new Error("DATABASE_URL is not set on the server.");
  await ensureMembersTable(sql);
  // Owner always keeps Pro access regardless of billing events.
  const member = await getBillingStateByMemberId(memberId);
  const plan =
    member && member.email.toLowerCase() === OWNER_EMAIL.toLowerCase()
      ? "professional"
      : (update.plan ?? null);
  await sql`
    UPDATE members SET
      plan = COALESCE(${plan}, plan),
      billing_period = COALESCE(${update.period ?? null}, billing_period),
      bachs_customer_id = COALESCE(${update.bachsCustomerId ?? null}, bachs_customer_id),
      bachs_subscription_id = CASE
        WHEN ${update.bachsSubscriptionId === null} THEN NULL
        ELSE COALESCE(${update.bachsSubscriptionId ?? null}, bachs_subscription_id) END,
      billing_provider = COALESCE(${update.billingProvider ?? null}, billing_provider),
      subscription_currency = COALESCE(${update.subscriptionCurrency ?? null}, subscription_currency),
      paystack_customer_code = COALESCE(${update.paystackCustomerCode ?? null}, paystack_customer_code),
      paystack_subscription_code = CASE
        WHEN ${update.paystackSubscriptionCode === null} THEN NULL
        ELSE COALESCE(${update.paystackSubscriptionCode ?? null}, paystack_subscription_code) END,
      paystack_email_token = CASE
        WHEN ${update.paystackEmailToken === null} THEN NULL
        ELSE COALESCE(${update.paystackEmailToken ?? null}, paystack_email_token) END,
      paystack_plan_code = COALESCE(${update.paystackPlanCode ?? null}, paystack_plan_code),
      subscription_status = COALESCE(${update.subscriptionStatus ?? null}, subscription_status),
      subscription_amount = COALESCE(${update.subscriptionAmount ?? null}, subscription_amount),
      current_period_end = COALESCE(${update.currentPeriodEnd ?? null}::timestamptz, current_period_end),
      subscription_started_at = COALESCE(${update.subscriptionStartedAt ?? null}::timestamptz, subscription_started_at),
      current_period_start = COALESCE(${update.currentPeriodStart ?? null}::timestamptz, current_period_start),
      subscription_cancelled_at = COALESCE(${update.subscriptionCancelledAt ?? null}::timestamptz, subscription_cancelled_at),
      cancel_at_period_end = COALESCE(${update.cancelAtPeriodEnd ?? null}, cancel_at_period_end),
      intro_used = intro_used OR ${update.introUsed ?? false},
      retention_state = COALESCE(${update.retentionState ?? null}, retention_state)
    WHERE id = ${memberId}`;
  if (update.plan) await evaluateReferralsForInvitee(memberId).catch(() => null);
}

const PREPAID_RANK: Record<string, number> = { free: 0, basic: 1, creator: 2, professional: 3 };

/**
 * Grant/extend a Nigeria NGN plan pass from a verified Bachs payment.
 * Idempotent on the payment reference: the billing_payments row is the
 * claim, so duplicate webhook deliveries can never extend twice.
 * Same plan renews from the current expiry; a higher plan starts now;
 * a lower plan bought while a higher pass is live extends that pass
 * (checkout blocks this, the webhook stays generous rather than lose
 * a paid payment). Returns the new expiry, or null if already granted.
 */
export async function grantPrepaidPlan(input: {
  memberId: string;
  plan: string;
  period: string;
  accessDays: number;
  reference: string;
  amountUsd: number;
  environment: string;
  intro?: boolean;
  bachsCustomerId?: string | null;
}): Promise<string | null> {
  const sql = getSql();
  if (!sql) throw new Error("DATABASE_URL is not set on the server.");
  await ensureMembersTable(sql);
  const rows = (await sql`
    WITH payment AS (
      INSERT INTO billing_payments
        (id, member_id, subscription_id, environment, kind, status, amount,
         currency, plan, period, paid_at)
      VALUES (${input.reference}, ${input.memberId}, NULL,
        ${input.environment}, ${"prepaid_plan"}, ${"paid"},
        ${input.amountUsd}, ${"USD"}, ${input.plan}, ${input.period}, now())
      ON CONFLICT (id) DO NOTHING
      RETURNING id
    ), updated AS (
      UPDATE members SET
        prepaid_plan = CASE
          WHEN prepaid_until > now()
            AND COALESCE(${PREPAID_RANK[input.plan] ?? 0}, 0) <
                CASE prepaid_plan WHEN 'basic' THEN 1 WHEN 'creator' THEN 2
                     WHEN 'professional' THEN 3 ELSE 0 END
          THEN prepaid_plan ELSE ${input.plan} END,
        prepaid_until = (
          CASE
            WHEN prepaid_until > now()
              AND COALESCE(${PREPAID_RANK[input.plan] ?? 0}, 0) <=
                  CASE prepaid_plan WHEN 'basic' THEN 1 WHEN 'creator' THEN 2
                       WHEN 'professional' THEN 3 ELSE 0 END
            THEN prepaid_until ELSE now() END
        ) + (${input.accessDays} || ' days')::interval,
        billing_period = ${input.period},
        subscription_status = 'prepaid',
        billing_provider = 'bachs',
        subscription_amount = ${input.amountUsd},
        current_period_start = now(),
        current_period_end = (
          CASE
            WHEN prepaid_until > now()
              AND COALESCE(${PREPAID_RANK[input.plan] ?? 0}, 0) <=
                  CASE prepaid_plan WHEN 'basic' THEN 1 WHEN 'creator' THEN 2
                       WHEN 'professional' THEN 3 ELSE 0 END
            THEN prepaid_until ELSE now() END
        ) + (${input.accessDays} || ' days')::interval,
        intro_used = intro_used OR ${input.intro ?? false},
        bachs_customer_id = COALESCE(${input.bachsCustomerId ?? null}, bachs_customer_id)
      WHERE id = ${input.memberId} AND EXISTS (SELECT 1 FROM payment)
      RETURNING prepaid_until
    )
    SELECT prepaid_until FROM updated`) as Array<Record<string, unknown>>;
  if (!rows[0]) return null;
  await evaluateReferralsForInvitee(input.memberId).catch(() => null);
  return isoValue(rows[0].prepaid_until) || null;
}

export async function recordCancelReasonDb(
  memberId: string,
  reason: string,
  detail: string,
): Promise<void> {
  const sql = getSql();
  if (!sql) return;
  await ensureMembersTable(sql);
  const text = detail.trim() ? `${reason} — ${detail.trim()}` : reason;
  await sql`
    UPDATE members
    SET last_cancel_reason = ${text.slice(0, 500)}, last_cancel_at = now()
    WHERE id = ${memberId}`;
}

export async function getCachedBachsProduct(
  environment: string,
  sku: string,
): Promise<string | null> {
  const sql = getSql();
  if (!sql) return null;
  await ensureMembersTable(sql);
  const rows = (await sql`
    SELECT product_id FROM billing_products
    WHERE environment = ${environment} AND sku = ${sku} LIMIT 1`) as Array<
    Record<string, unknown>
  >;
  return rows[0] ? String(rows[0].product_id) : null;
}

export async function cacheBachsProduct(
  environment: string,
  sku: string,
  productId: string,
): Promise<void> {
  const sql = getSql();
  if (!sql) return;
  await ensureMembersTable(sql);
  await sql`
    INSERT INTO billing_products (environment, sku, product_id)
    VALUES (${environment}, ${sku}, ${productId})
    ON CONFLICT (environment, sku) DO UPDATE SET product_id = EXCLUDED.product_id`;
}

export async function billingEventProcessed(eventId: string): Promise<boolean> {
  const sql = getSql();
  if (!sql) return false;
  await ensureMembersTable(sql);
  const rows = (await sql`
    SELECT id FROM billing_events WHERE id = ${eventId} LIMIT 1`) as unknown[];
  return rows.length > 0;
}

export async function markBillingEventProcessed(
  eventId: string,
  type: string,
): Promise<void> {
  const sql = getSql();
  if (!sql) return;
  await ensureMembersTable(sql);
  await sql`
    INSERT INTO billing_events (id, type) VALUES (${eventId}, ${type})
    ON CONFLICT (id) DO NOTHING`;
}

export interface BillingPaymentRow {
  id: string;
  memberId: string | null;
  subscriptionId: string | null;
  environment: string;
  kind: string;
  status: string;
  amount: number;
  currency: string;
  plan: string | null;
  period: string | null;
  paidAt: string;
}

export async function recordBillingPayment(
  payment: Omit<BillingPaymentRow, "paidAt"> & { paidAt?: string | null },
): Promise<void> {
  const sql = getSql();
  if (!sql) throw new Error("DATABASE_URL is not set on the server.");
  await ensureMembersTable(sql);
  // Canonical semantics: amount is always USD. Bachs collection events may
  // report a local-currency settlement figure; normalize before storing so
  // display conversion never relabels e.g. a naira amount as euros/dollars.
  const amountUsd = normalizeBachsAmountUsd({
    amount: payment.amount, currency: payment.currency,
    kind: payment.kind, reference: payment.id,
  });
  await sql`
    INSERT INTO billing_payments
      (id, member_id, subscription_id, environment, kind, status, amount,
       currency, plan, period, paid_at)
    VALUES (${payment.id}, ${payment.memberId}, ${payment.subscriptionId},
      ${payment.environment}, ${payment.kind}, ${payment.status},
      ${amountUsd}, ${"USD"}, ${payment.plan},
      ${payment.period},
      COALESCE(${payment.paidAt ?? null}::timestamptz, now()))
    ON CONFLICT (id) DO UPDATE SET
      member_id = COALESCE(EXCLUDED.member_id, billing_payments.member_id),
      status = EXCLUDED.status,
      amount = EXCLUDED.amount,
      currency = EXCLUDED.currency`;
  if (payment.memberId) {
    // payments_count is always derived from real paid invoices.
    await sql`
      UPDATE members SET payments_count = (
        SELECT COUNT(*)::int FROM billing_payments
        WHERE member_id = ${payment.memberId}
          AND kind = 'invoice' AND status = 'paid' AND amount > 0
      ) WHERE id = ${payment.memberId}`;
  }
}

export async function listBillingPayments(
  memberId: string,
  limit = 24,
): Promise<BillingPaymentRow[]> {
  const sql = getSql();
  if (!sql) return [];
  await ensureMembersTable(sql);
  const rows = (await sql`
    SELECT id, member_id, subscription_id, environment, kind, status,
      amount, currency, plan, period, paid_at
    FROM billing_payments WHERE member_id = ${memberId}
    ORDER BY paid_at DESC LIMIT ${limit}`) as Array<Record<string, unknown>>;
  return rows.map((row) => ({
    id: String(row.id),
    memberId: row.member_id ? String(row.member_id) : null,
    subscriptionId: row.subscription_id ? String(row.subscription_id) : null,
    environment: String(row.environment ?? "sandbox"),
    kind: String(row.kind ?? "invoice"),
    status: String(row.status ?? "paid"),
    amount: Number(row.amount ?? 0),
    currency: String(row.currency ?? "USD"),
    plan: row.plan ? String(row.plan) : null,
    period: row.period ? String(row.period) : null,
    paidAt: isoValue(row.paid_at),
  }));
}

/** Successful paid amounts for a member — drives retention eligibility. */
export async function paidAmountsForMember(
  memberId: string,
): Promise<number[]> {
  const sql = getSql();
  if (!sql) return [];
  await ensureMembersTable(sql);
  const rows = (await sql`
    SELECT id, kind, amount, currency FROM billing_payments
    WHERE member_id = ${memberId} AND kind = 'invoice'
      AND status = 'paid' AND amount > 0
    ORDER BY paid_at ASC`) as Array<Record<string, unknown>>;
  return rows.map((row) => normalizeBachsAmountUsd({
    amount: Number(row.amount ?? 0), currency: String(row.currency ?? "USD"),
    kind: String(row.kind ?? "invoice"), reference: String(row.id ?? ""),
  }));
}

export interface BillingSummary {
  /** Monthly-normalised value of live paid subscriptions (USD). */
  mrr: number;
  activeSubscriptions: number;
  /** Net collected from real payments, split by environment. */
  collectedSandbox: number;
  collectedLive: number;
  paymentsCount: number;
}

export async function getBillingSummary(): Promise<BillingSummary> {
  const empty: BillingSummary = {
    mrr: 0,
    activeSubscriptions: 0,
    collectedSandbox: 0,
    collectedLive: 0,
    paymentsCount: 0,
  };
  const sql = getSql();
  if (!sql) return empty;
  await ensureMembersTable(sql);
  const subs = (await sql`
    SELECT billing_period, subscription_amount FROM members
    WHERE (bachs_subscription_id IS NOT NULL OR paystack_subscription_code IS NOT NULL)
      AND subscription_status IN ('active', 'trialing', 'past_due')
      AND email <> ${OWNER_EMAIL.toLowerCase()}`) as Array<
    Record<string, unknown>
  >;
  let mrr = 0;
  for (const row of subs) {
    const amount = Number(row.subscription_amount ?? 0);
    mrr += row.billing_period === "yearly" ? amount / 12 : amount;
  }
  // Normalize each row to USD in JS: historical rows may hold a
  // local-currency settlement figure in amount (see recordBillingPayment).
  const paymentRows = (await sql`
    SELECT id, environment, kind, status, amount, currency
    FROM billing_payments`) as Array<Record<string, unknown>>;
  const summary = { ...empty, mrr: Math.round(mrr * 100) / 100, activeSubscriptions: subs.length };
  for (const row of paymentRows) {
    const usd = normalizeBachsAmountUsd({
      amount: Number(row.amount ?? 0), currency: String(row.currency ?? "USD"),
      kind: String(row.kind ?? ""), reference: String(row.id ?? ""),
    });
    const signed = row.status === "paid" ? usd : row.status === "refund" ? -Math.abs(usd) : 0;
    if (row.environment === "live") summary.collectedLive += signed;
    else summary.collectedSandbox += signed;
    if (row.kind === "invoice" && row.status === "paid") summary.paymentsCount += 1;
  }
  summary.collectedLive = Math.round(summary.collectedLive * 100) / 100;
  summary.collectedSandbox = Math.round(summary.collectedSandbox * 100) / 100;
  return summary;
}

// ---------------------------------------------------------------------------
// Referrals. Friend Creator -> inviter 1 free Starter month; friend
// Pro -> inviter 1 free Creator month; friend Starter -> nothing.
// Once per friend, one reward month at a time, no stacking/banking; when
// several friends qualify the HIGHEST friend plan sets the reward, and a
// higher reward earned during an active reward month upgrades + extends it.
// members.plan stays the paid/base plan; the reward lives in
// reward_plan/reward_until and effectivePlanOf() takes the higher of the
// two while the reward is live, so expiry downgrades automatically.
// ---------------------------------------------------------------------------

export const REFERRAL_COOKIE = "postbeam_ref";

const REWARD_FOR_FRIEND: Partial<Record<PlanId, PlanId>> = {
  creator: "basic",
  professional: "creator",
};

export interface ReferralRow {
  id: string;
  inviterId: string;
  inviteeId: string;
  inviteeEmail: string;
  inviteeName: string;
  friendPlan: string | null;
  rewardPlan: string | null;
  status: "pending" | "earned" | "applied";
  createdAt: string;
  earnedAt: string | null;
}

function mapReferral(row: Record<string, unknown>): ReferralRow {
  const status = String(row.status ?? "pending");
  return {
    id: String(row.id),
    inviterId: String(row.inviter_id),
    inviteeId: String(row.invitee_id),
    inviteeEmail: String(row.invitee_email ?? ""),
    inviteeName: String(row.invitee_name ?? ""),
    friendPlan: row.friend_plan ? String(row.friend_plan) : null,
    rewardPlan: row.reward_plan ? String(row.reward_plan) : null,
    status: status === "earned" || status === "applied" ? status : "pending",
    createdAt: isoValue(row.created_at),
    earnedAt: isoValue(row.earned_at) || null,
  };
}

const REFERRAL_SELECT = `
  SELECT r.id, r.inviter_id, r.invitee_id, r.invitee_email,
    COALESCE(m.name, '') AS invitee_name, r.friend_plan, r.reward_plan,
    r.status, r.created_at, r.earned_at
  FROM referrals r LEFT JOIN members m ON m.id = r.invitee_id`;

export async function ensureReferralCode(memberId: string): Promise<string | null> {
  const sql = getSql();
  if (!sql) return null;
  await ensureMembersTable(sql);
  const rows = (await sql`SELECT referral_code FROM members WHERE id = ${memberId} LIMIT 1`) as Array<Record<string, unknown>>;
  if (!rows[0]) return null;
  if (rows[0].referral_code) return String(rows[0].referral_code);
  const alphabet = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
  for (let attempt = 0; attempt < 20; attempt++) {
    let code = "";
    const bytes = crypto.getRandomValues(new Uint8Array(8));
    for (const b of bytes) code += alphabet[b % alphabet.length];
    try {
      const updated = (await sql`
        UPDATE members SET referral_code = ${code}
        WHERE id = ${memberId} AND referral_code IS NULL
        RETURNING referral_code`) as Array<Record<string, unknown>>;
      if (updated[0]) return String(updated[0].referral_code);
      const again = (await sql`SELECT referral_code FROM members WHERE id = ${memberId} LIMIT 1`) as Array<Record<string, unknown>>;
      if (again[0]?.referral_code) return String(again[0].referral_code);
    } catch { /* code collision — retry */ }
  }
  return null;
}

async function findInviterByCode(code: string): Promise<{ id: string; email: string } | null> {
  const sql = getSql();
  if (!sql) return null;
  const clean = code.trim().replace(/^@+/, "").slice(0, 64);
  if (!clean) return null;
  // Real codes, plus legacy ?ref=<username> links (email prefix) so links
  // shared before codes existed still attribute.
  const rows = (await sql`
    SELECT id, email FROM members
    WHERE referral_code = ${clean.toUpperCase()}
       OR lower(split_part(email, '@', 1)) = ${clean.toLowerCase()}
    ORDER BY CASE WHEN referral_code = ${clean.toUpperCase()} THEN 0 ELSE 1 END
    LIMIT 1`) as Array<Record<string, unknown>>;
  return rows[0] ? { id: String(rows[0].id), email: String(rows[0].email) } : null;
}

/**
 * Attribute a member to an inviter from a referral code. New members only
 * at Google sign-in; `allowRecent` additionally permits backfill for
 * accounts created in the last 30 days (links shared before tracking
 * existed), which is how an already-paid referred friend gets counted.
 * Never self-referral, never overwrites an existing attribution.
 */
export async function attributeReferral(
  session: PostbeamSession,
  code: string | null | undefined,
  opts: { isNewMember: boolean; allowRecent?: boolean },
): Promise<boolean> {
  const sql = getSql();
  if (!sql || !code) return false;
  try {
    await ensureMembersTable(sql);
    const invitee = await getMemberForSession(session);
    if (!invitee) return false;
    if (!opts.isNewMember) {
      if (!opts.allowRecent) return false;
      const ageMs = Date.now() - new Date(invitee.createdAt).getTime();
      if (!Number.isFinite(ageMs) || ageMs > 30 * 24 * 60 * 60 * 1000) return false;
    }
    const inviter = await findInviterByCode(code);
    if (!inviter || inviter.id === invitee.id) return false;
    if (inviter.email.toLowerCase() === invitee.email.toLowerCase()) return false;
    const inserted = (await sql`
      INSERT INTO referrals (id, inviter_id, invitee_id, invitee_email)
      VALUES (${crypto.randomUUID()}, ${inviter.id}, ${invitee.id}, ${invitee.email.toLowerCase()})
      ON CONFLICT (invitee_id) DO NOTHING
      RETURNING id`) as unknown[];
    if (inserted.length > 0) {
      // Friend may already be on a qualifying plan (testing/backfill case).
      await evaluateReferralsForInviter(inviter.id).catch(() => null);
      return true;
    }
    return false;
  } catch (error) {
    console.error("[postbeam] attributeReferral failed:", sanitizeDbError(error));
    return false;
  }
}

/**
 * Apply any qualifying, not-yet-applied rewards for one inviter.
 * Highest friend plan wins; one reward month at a time.
 */
export async function evaluateReferralsForInviter(inviterId: string): Promise<void> {
  const sql = getSql();
  if (!sql) return;
  await ensureMembersTable(sql);
  const inviterRows = (await sql`
    SELECT id, email, plan, blocked, reward_plan, reward_until
    FROM members WHERE id = ${inviterId} LIMIT 1`) as Array<Record<string, unknown>>;
  const inviter = inviterRows[0];
  if (!inviter) return;
  if (String(inviter.email).toLowerCase() === OWNER_EMAIL.toLowerCase()) return;

  // Clear an expired reward so the next reward starts clean.
  const untilRaw = inviter.reward_until;
  const untilMs = untilRaw instanceof Date ? untilRaw.getTime()
    : untilRaw ? new Date(String(untilRaw)).getTime() : 0;
  const rewardActive = Boolean(inviter.reward_plan) && untilMs > Date.now();
  if (inviter.reward_plan && !rewardActive) {
    await sql`UPDATE members SET reward_plan = NULL, reward_until = NULL WHERE id = ${inviterId}`;
  }

  const pending = (await sql`
    SELECT r.id, m.plan AS invitee_plan
    FROM referrals r JOIN members m ON m.id = r.invitee_id
    WHERE r.inviter_id = ${inviterId} AND r.status <> 'applied'`) as Array<Record<string, unknown>>;
  const qualifying = pending
    .map((r) => {
      const friendPlan = normalizePlan(r.invitee_plan);
      return { id: String(r.id), friendPlan, rewardPlan: REWARD_FOR_FRIEND[friendPlan] ?? null };
    })
    .filter((r): r is { id: string; friendPlan: PlanId; rewardPlan: PlanId } => r.rewardPlan !== null);
  if (qualifying.length === 0) return;

  if (inviter.blocked) {
    for (const q of qualifying) {
      await sql`UPDATE referrals SET status = 'earned', friend_plan = ${q.friendPlan},
        reward_plan = ${q.rewardPlan}, earned_at = COALESCE(earned_at, now())
        WHERE id = ${q.id}`;
    }
    return;
  }

  const best = qualifying.reduce((a, b) =>
    PLAN_RANK[b.rewardPlan] > PLAN_RANK[a.rewardPlan] ? b : a);
  const activeReward = rewardActive ? normalizePlan(inviter.reward_plan) : null;

  if (!activeReward) {
    await sql`UPDATE members SET reward_plan = ${best.rewardPlan},
      reward_until = now() + interval '30 days' WHERE id = ${inviterId}`;
  } else if (PLAN_RANK[best.rewardPlan] > PLAN_RANK[activeReward]) {
    // Higher friend plan during an active reward: upgrade + extend a month.
    await sql`UPDATE members SET reward_plan = ${best.rewardPlan},
      reward_until = GREATEST(reward_until, now()) + interval '30 days'
      WHERE id = ${inviterId}`;
  }
  // Same/lower reward during an active month: consumed, no banking/stacking.
  for (const q of qualifying) {
    await sql`UPDATE referrals SET status = 'applied', friend_plan = ${q.friendPlan},
      reward_plan = ${q.rewardPlan}, earned_at = COALESCE(earned_at, now())
      WHERE id = ${q.id}`;
  }
}

/** A member's plan changed — reward whoever invited them, if qualifying. */
export async function evaluateReferralsForInvitee(inviteeId: string): Promise<void> {
  const sql = getSql();
  if (!sql) return;
  await ensureMembersTable(sql);
  const rows = (await sql`
    SELECT inviter_id FROM referrals WHERE invitee_id = ${inviteeId} LIMIT 1`) as Array<Record<string, unknown>>;
  if (rows[0]) await evaluateReferralsForInviter(String(rows[0].inviter_id));
}

/** Backfill evaluation on a member's own visits (inviter + invitee sides). */
export async function evaluateReferralsForMember(memberId: string): Promise<void> {
  await evaluateReferralsForInviter(memberId).catch(() => null);
  await evaluateReferralsForInvitee(memberId).catch(() => null);
}

export interface ReferralSummary {
  code: string | null;
  invited: ReferralRow[];
  invitedCount: number;
  earnedCount: number;
  rewardPlan: string | null;
  rewardUntil: string | null;
  effectivePlan: PlanId;
  paidPlan: PlanId;
}

export async function getReferralSummary(memberId: string): Promise<ReferralSummary | null> {
  const sql = getSql();
  if (!sql) return null;
  await ensureMembersTable(sql);
  await evaluateReferralsForMember(memberId);
  const code = await ensureReferralCode(memberId);
  const member = await getMemberById(memberId);
  if (!member) return null;
  const rows = (await sql.query(
    `${REFERRAL_SELECT} WHERE r.inviter_id = $1 ORDER BY r.created_at DESC LIMIT 200`,
    [memberId],
  )) as Array<Record<string, unknown>>;
  const invited = rows.map(mapReferral);
  const rewardLive = member.rewardUntil
    ? new Date(member.rewardUntil).getTime() > Date.now() : false;
  return {
    code,
    invited,
    invitedCount: invited.length,
    earnedCount: invited.filter((r) => r.status === "applied").length,
    rewardPlan: rewardLive ? member.rewardPlan : null,
    rewardUntil: rewardLive ? member.rewardUntil : null,
    effectivePlan: normalizePlan(member.plan),
    paidPlan: normalizePlan(member.paidPlan),
  };
}

export interface AdminReferralInviter {
  inviterId: string;
  inviterName: string;
  inviterEmail: string;
  inviterAvatarUrl: string | null;
  invitedCount: number;
  friends: Array<{
    inviteeEmail: string;
    inviteeName: string;
    inviteeAvatarUrl: string | null;
    friendPlan: string | null;
    currentPlan: string;
    rewardPlan: string | null;
    status: string;
    createdAt: string;
  }>;
  earnedCount: number;
  rewardPlan: string | null;
  rewardUntil: string | null;
  currentPlan: string;
  paidPlan: string;
}

export async function listAdminReferrals(): Promise<AdminReferralInviter[]> {
  const sql = getSql();
  if (!sql) return [];
  await ensureMembersTable(sql);
  const rows = (await sql`
    SELECT r.inviter_id, r.invitee_email, r.friend_plan, r.reward_plan,
      r.status, r.created_at,
      inv.name AS inviter_name, inv.email AS inviter_email, inv.avatar_url AS inviter_avatar_url,
      inv.plan AS inviter_paid_plan, inv.reward_plan AS inviter_reward_plan,
      inv.reward_until AS inviter_reward_until,
      inv.granted_plan AS inviter_granted_plan, inv.grant_until AS inviter_grant_until,
      inv.email AS inviter_email_for_plan,
      COALESCE(m.name, '') AS invitee_name, m.avatar_url AS invitee_avatar_url, COALESCE(m.plan, 'free') AS invitee_current_plan
    FROM referrals r
    JOIN members inv ON inv.id = r.inviter_id
    LEFT JOIN members m ON m.id = r.invitee_id
    ORDER BY r.created_at DESC LIMIT 1000`) as Array<Record<string, unknown>>;
  const byInviter = new Map<string, AdminReferralInviter>();
  for (const row of rows) {
    const inviterId = String(row.inviter_id);
    let entry = byInviter.get(inviterId);
    if (!entry) {
      const rewardUntil = isoValue(row.inviter_reward_until) || null;
      const rewardLive = rewardUntil ? new Date(rewardUntil).getTime() > Date.now() : false;
      entry = {
        inviterId,
        inviterName: String(row.inviter_name ?? ""),
        inviterEmail: String(row.inviter_email ?? ""),
        inviterAvatarUrl: row.inviter_avatar_url ? String(row.inviter_avatar_url) : null,
        invitedCount: 0,
        friends: [],
        earnedCount: 0,
        rewardPlan: rewardLive && row.inviter_reward_plan ? String(row.inviter_reward_plan) : null,
        rewardUntil: rewardLive ? rewardUntil : null,
        currentPlan: effectivePlanOf({
          plan: row.inviter_paid_plan,
          reward_plan: row.inviter_reward_plan,
          reward_until: row.inviter_reward_until,
          granted_plan: row.inviter_granted_plan,
          grant_until: row.inviter_grant_until,
          email: row.inviter_email_for_plan,
        }),
        paidPlan: String(row.inviter_paid_plan ?? "free"),
      };
      byInviter.set(inviterId, entry);
    }
    entry.invitedCount += 1;
    if (row.status === "applied") entry.earnedCount += 1;
    entry.friends.push({
      inviteeEmail: String(row.invitee_email ?? ""),
      inviteeName: String(row.invitee_name ?? ""),
      inviteeAvatarUrl: row.invitee_avatar_url ? String(row.invitee_avatar_url) : null,
      friendPlan: row.friend_plan ? String(row.friend_plan) : null,
      currentPlan: String(row.invitee_current_plan ?? "free"),
      rewardPlan: row.reward_plan ? String(row.reward_plan) : null,
      status: String(row.status ?? "pending"),
      createdAt: isoValue(row.created_at),
    });
  }
  return [...byInviter.values()].sort((a, b) => b.invitedCount - a.invitedCount);
}


// ---------------------------------------------------------------------------
// X credits (Pro only): 5 credits per X post, 150 free every 30 days on Pro,
// packs 100/$10, 200/$20, 500/$50. Ledger reference is unique so webhook
// retries / double clicks can never grant or deduct twice.
// ---------------------------------------------------------------------------
export interface XCreditState {
  balance: number;
  freeUntil: string | null;
  history: Array<{ id: string; delta: number; balanceAfter: number; kind: string; reference: string; amountUsd: number | null; createdAt: string }>;
}

export async function getXCreditState(memberId: string): Promise<XCreditState> {
  const sql = getSql();
  if (!sql) return { balance: 0, freeUntil: null, history: [] };
  await ensureMembersTable(sql);
  const rows = (await sql`SELECT x_credits, x_credits_free_until FROM members WHERE id = ${memberId} LIMIT 1`) as Array<Record<string, unknown>>;
  const ledger = (await sql`SELECT id, delta, balance_after, kind, reference, amount_usd, created_at FROM x_credit_ledger WHERE member_id = ${memberId} ORDER BY created_at DESC LIMIT 24`) as Array<Record<string, unknown>>;
  const iso = (v: unknown) => v instanceof Date ? v.toISOString() : v ? String(v) : null;
  return {
    balance: Number(rows[0]?.x_credits ?? 0),
    freeUntil: iso(rows[0]?.x_credits_free_until),
    // Purchase rows always show the canonical pack USD price, repairing
    // historical rows where a local-currency settlement amount was stored
    // in amount_usd (e.g. 30447.50 for the $20 / 200-credit pack).
    history: ledger.map((r) => {
      const delta = Number(r.delta ?? 0);
      const kind = String(r.kind ?? "");
      const stored = r.amount_usd == null ? null : Number(r.amount_usd);
      return { id: String(r.id), delta, balanceAfter: Number(r.balance_after ?? 0), kind, reference: String(r.reference ?? ""), amountUsd: kind === "purchase" ? creditPurchasePriceUsd(delta, stored) : stored, createdAt: iso(r.created_at) ?? "" };
    }),
  };
}

/** Grant the Pro 150 free credits if the last 30-day grant has expired. Atomic. */
export async function ensureProFreeXCredits(memberId: string): Promise<boolean> {
  const sql = getSql(); if (!sql) return false;
  await ensureMembersTable(sql);
  const ref = `pro-free-${memberId}-${new Date().toISOString().slice(0, 10)}-${crypto.randomUUID()}`;
  const rows = (await sql`
    WITH locked AS MATERIALIZED (
      SELECT pg_advisory_xact_lock(hashtextextended(${memberId}, 0)) AS ok
    ), granted AS (
      UPDATE members SET x_credits = x_credits + 150,
        x_credits_free_until = now() + interval '30 days'
      WHERE id = ${memberId} AND (x_credits_free_until IS NULL OR x_credits_free_until <= now())
        AND EXISTS (SELECT 1 FROM locked)
      RETURNING x_credits
    ), logged AS (
      INSERT INTO x_credit_ledger (id, member_id, delta, balance_after, kind, reference)
      SELECT ${crypto.randomUUID()}, ${memberId}, 150, x_credits, 'pro_free', ${ref} FROM granted
      RETURNING id
    ) SELECT * FROM logged`) as unknown[];
  return rows.length > 0;
}

/** Add purchased credits once per checkout reference (webhook-safe). */
export async function addPurchasedXCredits(memberId: string, credits: number, reference: string, amountUsd: number): Promise<boolean> {
  const sql = getSql(); if (!sql || credits <= 0 || !Number.isInteger(credits)) return false;
  // Never trust a Bachs-reported settlement amount as USD for a known pack.
  amountUsd = creditPurchasePriceUsd(credits, amountUsd);
  await ensureMembersTable(sql);
  // Per-member advisory lock serializes every credit change for this member
  // inside the single statement, so balance_after is always exact and a
  // duplicate webhook event (same reference) can never grant twice.
  const rows = (await sql`
    WITH locked AS MATERIALIZED (
      SELECT pg_advisory_xact_lock(hashtextextended(${memberId}, 0)) AS ok
    ), existing AS MATERIALIZED (
      SELECT id FROM x_credit_ledger, locked
      WHERE reference = ${reference} AND member_id = ${memberId}
    ), updated AS (
      UPDATE members SET x_credits = x_credits + ${credits}
      WHERE id = ${memberId} AND NOT EXISTS (SELECT 1 FROM existing)
      RETURNING x_credits
    ), logged AS (
      INSERT INTO x_credit_ledger (id, member_id, delta, balance_after, kind, reference, amount_usd)
      SELECT ${crypto.randomUUID()}, ${memberId}, ${credits}, x_credits, 'purchase', ${reference}, ${amountUsd}
      FROM updated ON CONFLICT (reference) DO NOTHING RETURNING id
    ) SELECT id FROM logged`) as unknown[];
  return rows.length > 0;
}

/**
 * Deduct 5 credits for one real X post. X publishing is not connected yet,
 * so nothing calls this today — never deduct without a real X post.
 * When X goes live: check balance, call the X API, and deduct with a
 * stable per-post reference once X confirms the post (or deduct as a
 * reservation and call refundXPostCredits if X rejects it). A retry with
 * the same reference never deducts twice. Returns the new balance, or
 * null when the balance is under 5.
 */
export async function deductXPostCredits(memberId: string, reference: string): Promise<number | null> {
  const sql = getSql(); if (!sql || !reference) return null;
  await ensureMembersTable(sql);
  // Scope the idempotency reference to this member so one member's post
  // reference can never collide with another's.
  const scopedReference = `x-post:${memberId}:${reference}`;
  // Advisory lock + update-first: concurrent posts can never take the
  // balance below zero, balance_after is exact, and a retry with the same
  // reference returns the original result without deducting again.
  const rows = (await sql`
    WITH locked AS MATERIALIZED (
      SELECT pg_advisory_xact_lock(hashtextextended(${memberId}, 0)) AS ok
    ), existing AS MATERIALIZED (
      SELECT balance_after FROM x_credit_ledger, locked
      WHERE reference = ${scopedReference} AND member_id = ${memberId}
    ), updated AS (
      UPDATE members SET x_credits = x_credits - 5
      WHERE id = ${memberId} AND x_credits >= 5
        AND NOT EXISTS (SELECT 1 FROM existing)
      RETURNING x_credits
    ), logged AS (
      INSERT INTO x_credit_ledger (id, member_id, delta, balance_after, kind, reference)
      SELECT ${crypto.randomUUID()}, ${memberId}, -5, x_credits, 'x_post', ${scopedReference}
      FROM updated ON CONFLICT (reference) DO NOTHING RETURNING balance_after
    )
    SELECT balance_after FROM logged
    UNION ALL SELECT balance_after FROM existing
    LIMIT 1`) as Array<Record<string, unknown>>;
  return rows[0] ? Number(rows[0].balance_after ?? 0) : null;
}

/**
 * Give back the 5 credits for an X post that was deducted but did not go
 * out. Idempotent: only refunds when the original deduction exists, and
 * only once per post reference. Returns the new balance, or null when
 * there was nothing to refund.
 */
export async function refundXPostCredits(memberId: string, reference: string): Promise<number | null> {
  const sql = getSql(); if (!sql || !reference) return null;
  await ensureMembersTable(sql);
  const deductionReference = `x-post:${memberId}:${reference}`;
  const refundReference = `x-post-refund:${memberId}:${reference}`;
  const rows = (await sql`
    WITH locked AS MATERIALIZED (
      SELECT pg_advisory_xact_lock(hashtextextended(${memberId}, 0)) AS ok
    ), original AS MATERIALIZED (
      SELECT id FROM x_credit_ledger, locked
      WHERE reference = ${deductionReference} AND member_id = ${memberId} AND kind = 'x_post'
    ), existing AS MATERIALIZED (
      SELECT balance_after FROM x_credit_ledger, locked
      WHERE reference = ${refundReference} AND member_id = ${memberId}
    ), updated AS (
      UPDATE members SET x_credits = x_credits + 5
      WHERE id = ${memberId}
        AND EXISTS (SELECT 1 FROM original)
        AND NOT EXISTS (SELECT 1 FROM existing)
      RETURNING x_credits
    ), logged AS (
      INSERT INTO x_credit_ledger (id, member_id, delta, balance_after, kind, reference)
      SELECT ${crypto.randomUUID()}, ${memberId}, 5, x_credits, 'x_post_refund', ${refundReference}
      FROM updated ON CONFLICT (reference) DO NOTHING RETURNING balance_after
    )
    SELECT balance_after FROM logged
    UNION ALL SELECT balance_after FROM existing
    LIMIT 1`) as Array<Record<string, unknown>>;
  return rows[0] ? Number(rows[0].balance_after ?? 0) : null;
}
