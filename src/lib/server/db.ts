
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
  createdAt: string;
  lastSeenAt: string | null;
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
    SELECT id, email, name, avatar_url, plan, status, created_at, last_seen_at
    FROM members
    ORDER BY created_at DESC`) as Array<Record<string, unknown>>;
  return rows.map((row) => ({
    id: String(row.id),
    email: String(row.email),
    name: String(row.name ?? ""),
    avatarUrl: row.avatar_url ? String(row.avatar_url) : null,
    plan: String(row.plan ?? "free"),
    status: String(row.status ?? "Active"),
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
