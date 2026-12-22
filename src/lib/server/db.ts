
import { neon, type NeonQueryFunction } from "@neondatabase/serverless";
import { OWNER_EMAIL } from "../owner";
import type { PostbeamSession } from "./auth";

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
        CREATE TABLE IF NOT EXISTS refund_records (
          id TEXT PRIMARY KEY,
          member_id TEXT NOT NULL,
          amount NUMERIC NOT NULL,
          note TEXT NOT NULL DEFAULT '',
          created_at TIMESTAMPTZ NOT NULL DEFAULT now()
        )`;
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
      RETURNING id`) as unknown[];
    if (updated.length === 0) {
      await sql`
        INSERT INTO members (id, email, name, avatar_url, plan, status, last_seen_at)
        VALUES (${session.sub}, ${email}, ${session.name ?? ""},
          ${session.picture ?? null}, ${insertPlan}, 'Active', now())`;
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

export async function listMembers(): Promise<MemberRow[]> {
  const sql = getSql();
  if (!sql) return [];
  await ensureMembersTable(sql);
  const rows = (await sql`
    SELECT id, email, name, avatar_url, plan, status, role, blocked, block_reason, credits, connections_reset_at, created_at, last_seen_at
    FROM members
    ORDER BY created_at DESC`) as Array<Record<string, unknown>>;
  return rows.map((row) => ({
    id: String(row.id),
    email: String(row.email),
    name: String(row.name ?? ""),
    avatarUrl: row.avatar_url ? String(row.avatar_url) : null,
    plan: String(row.plan ?? "free"),
    status: row.blocked ? "Blocked" : String(row.status ?? "Active"),
    role: row.role === "admin" ? "admin" : "member",
    blocked: Boolean(row.blocked),
    blockReason: row.block_reason ? String(row.block_reason) : null,
    credits: Number(row.credits ?? 0),
    connectionsResetAt: row.connections_reset_at instanceof Date
      ? row.connections_reset_at.toISOString()
      : row.connections_reset_at ? String(row.connections_reset_at) : null,
    createdAt:
      row.created_at instanceof Date
        ? row.created_at.toISOString()
        : String(row.created_at ?? ""),
    lastSeenAt:
      row.last_seen_at instanceof Date
        ? row.last_seen_at.toISOString()
        : row.last_seen_at
          ? String(row.last_seen_at)
          : null,
  }));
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
    plan: String(row.plan ?? "free"),
    status: row.blocked ? "Blocked" : String(row.status ?? "Active"),
    role: row.role === "admin" ? "admin" : "member",
    blocked: Boolean(row.blocked),
    blockReason: row.block_reason ? String(row.block_reason) : null,
    credits: Number(row.credits ?? 0),
    connectionsResetAt: iso(row.connections_reset_at),
    createdAt: iso(row.created_at) ?? "", lastSeenAt: iso(row.last_seen_at),
  };
}

export async function getMemberById(id: string): Promise<MemberRow | null> {
  const sql = getSql(); if (!sql) return null;
  await ensureMembersTable(sql);
  const rows = (await sql`SELECT id, email, name, avatar_url, plan, status, role, blocked, block_reason, credits, connections_reset_at, created_at, last_seen_at FROM members WHERE id = ${id} LIMIT 1`) as Array<Record<string, unknown>>;
  return rows[0] ? mapMember(rows[0]) : null;
}

export async function getMemberForSession(session: PostbeamSession): Promise<MemberRow | null> {
  const sql = getSql(); if (!sql) return null;
  await ensureMembersTable(sql);
  const rows = (await sql`SELECT id, email, name, avatar_url, plan, status, role, blocked, block_reason, credits, connections_reset_at, created_at, last_seen_at FROM members WHERE id = ${session.sub} OR email = ${session.email.toLowerCase()} LIMIT 1`) as Array<Record<string, unknown>>;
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
  | "add-credit" | "refund-record";

export async function applyMemberAction(
  memberId: string | null, action: MemberAction, value: Record<string, unknown>,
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
        const plan = String(value.plan ?? "");
        if (!["free", "basic", "creator", "professional"].includes(plan)) return { ok: false, error: "Unknown plan." };
        await sql`UPDATE members SET plan = ${plan} WHERE id = ${memberId}`; break;
      }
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
      case "add-credit": {
        const amount = Number(value.amount);
        if (!Number.isFinite(amount) || amount === 0) return { ok: false, error: "Enter a credit amount." };
        await sql`UPDATE members SET credits = credits + ${amount} WHERE id = ${memberId}`; break;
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
