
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
      await sql`ALTER TABLE members ADD COLUMN IF NOT EXISTS bachs_subscription_id TEXT`;
      await sql`ALTER TABLE members ADD COLUMN IF NOT EXISTS billing_period TEXT NOT NULL DEFAULT 'monthly'`;
      await sql`ALTER TABLE members ADD COLUMN IF NOT EXISTS subscription_status TEXT`;
      await sql`ALTER TABLE members ADD COLUMN IF NOT EXISTS subscription_amount NUMERIC`;
      await sql`ALTER TABLE members ADD COLUMN IF NOT EXISTS current_period_end TIMESTAMPTZ`;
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
  subscriptionStatus: string | null;
  subscriptionAmount: number | null;
  currentPeriodEnd: string | null;
  cancelAtPeriodEnd: boolean;
  paymentsCount: number;
  introUsed: boolean;
  retentionState: string;
}

const BILLING_SELECT = `
  SELECT id, email, plan, billing_period, bachs_customer_id,
    bachs_subscription_id, subscription_status, subscription_amount,
    current_period_end, cancel_at_period_end, payments_count, intro_used,
    retention_state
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
    subscriptionStatus: row.subscription_status
      ? String(row.subscription_status)
      : null,
    subscriptionAmount:
      row.subscription_amount === null || row.subscription_amount === undefined
        ? null
        : Number(row.subscription_amount),
    currentPeriodEnd: isoValue(row.current_period_end) || null,
    cancelAtPeriodEnd: Boolean(row.cancel_at_period_end),
    paymentsCount: Number(row.payments_count ?? 0),
    introUsed: Boolean(row.intro_used),
    retentionState: String(row.retention_state ?? "none"),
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
     ORDER BY CASE WHEN id = $1 THEN 0
                   WHEN bachs_subscription_id = $2 THEN 1
                   WHEN bachs_customer_id = $3 THEN 2 ELSE 3 END
     LIMIT 1`,
    [
      input.memberId ?? null,
      input.subscriptionId ?? null,
      input.customerId ?? null,
      input.email ? input.email.toLowerCase() : null,
    ],
  )) as Array<Record<string, unknown>>;
  return rows[0] ? mapBillingState(rows[0]) : null;
}

export interface BillingStateUpdate {
  plan?: string;
  period?: string;
  bachsCustomerId?: string | null;
  bachsSubscriptionId?: string | null;
  subscriptionStatus?: string | null;
  subscriptionAmount?: number | null;
  currentPeriodEnd?: string | null;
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
  // Owner always keeps Professional access regardless of billing events.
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
      subscription_status = COALESCE(${update.subscriptionStatus ?? null}, subscription_status),
      subscription_amount = COALESCE(${update.subscriptionAmount ?? null}, subscription_amount),
      current_period_end = COALESCE(${update.currentPeriodEnd ?? null}::timestamptz, current_period_end),
      cancel_at_period_end = COALESCE(${update.cancelAtPeriodEnd ?? null}, cancel_at_period_end),
      intro_used = intro_used OR ${update.introUsed ?? false},
      retention_state = COALESCE(${update.retentionState ?? null}, retention_state)
    WHERE id = ${memberId}`;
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
  await sql`
    INSERT INTO billing_payments
      (id, member_id, subscription_id, environment, kind, status, amount,
       currency, plan, period, paid_at)
    VALUES (${payment.id}, ${payment.memberId}, ${payment.subscriptionId},
      ${payment.environment}, ${payment.kind}, ${payment.status},
      ${payment.amount}, ${payment.currency}, ${payment.plan},
      ${payment.period},
      COALESCE(${payment.paidAt ?? null}::timestamptz, now()))
    ON CONFLICT (id) DO UPDATE SET
      member_id = COALESCE(EXCLUDED.member_id, billing_payments.member_id),
      status = EXCLUDED.status,
      amount = EXCLUDED.amount`;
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
    SELECT amount FROM billing_payments
    WHERE member_id = ${memberId} AND kind = 'invoice'
      AND status = 'paid' AND amount > 0
    ORDER BY paid_at ASC`) as Array<Record<string, unknown>>;
  return rows.map((row) => Number(row.amount ?? 0));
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
    WHERE bachs_subscription_id IS NOT NULL
      AND subscription_status IN ('active', 'trialing', 'past_due')
      AND email <> ${OWNER_EMAIL.toLowerCase()}`) as Array<
    Record<string, unknown>
  >;
  let mrr = 0;
  for (const row of subs) {
    const amount = Number(row.subscription_amount ?? 0);
    mrr += row.billing_period === "yearly" ? amount / 12 : amount;
  }
  const totals = (await sql`
    SELECT environment,
      COALESCE(SUM(CASE WHEN status = 'paid' THEN amount
                        WHEN status = 'refund' THEN -ABS(amount)
                        ELSE 0 END), 0) AS collected,
      COUNT(*) FILTER (WHERE kind = 'invoice' AND status = 'paid')::int AS paid_count
    FROM billing_payments GROUP BY environment`) as Array<
    Record<string, unknown>
  >;
  const summary = { ...empty, mrr: Math.round(mrr * 100) / 100, activeSubscriptions: subs.length };
  for (const row of totals) {
    if (row.environment === "live") summary.collectedLive = Number(row.collected ?? 0);
    else summary.collectedSandbox = Number(row.collected ?? 0);
    summary.paymentsCount += Number(row.paid_count ?? 0);
  }
  return summary;
}
