/**
 * db.ts — SERVER-ONLY Neon member database.
 *
 * DATABASE_URL is provisioned on Vercel (Neon integration);
 * POSTGRES_URL is accepted as fallback. When neither is set
 * every function degrades gracefully: no crash, sign-in still
 * works, and Admin shows "database not connected".
 */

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
      tableReady = null; // allow retry on next request
      throw error;
    });
  }
  return tableReady;
}

/**
 * Record/refresh a signed-in member. Never throws — a database
 * hiccup must not break Google sign-in.
 */
export async function upsertMember(
  session: PostbeamSession,
): Promise<boolean> {
  const sql = getSql();
  if (!sql || !session?.sub || !session.email) return false;
  const email = session.email.toLowerCase();
  const isOwner = email === OWNER_EMAIL.toLowerCase();
  try {
    await ensureMembersTable(sql);
    await sql`
      INSERT INTO members (id, email, name, avatar_url, plan, status, last_seen_at)
      VALUES (
        ${session.sub}, ${email}, ${session.name ?? ""},
        ${session.picture ?? null},
        ${isOwner ? "professional" : "free"}, 'Active', now()
      )
      ON CONFLICT (id) DO UPDATE SET
        email = EXCLUDED.email,
        name = CASE WHEN EXCLUDED.name <> '' THEN EXCLUDED.name ELSE members.name END,
        avatar_url = COALESCE(EXCLUDED.avatar_url, members.avatar_url),
        plan = CASE WHEN ${isOwner} THEN 'professional' ELSE members.plan END,
        last_seen_at = now()`;
    return true;
  } catch {
    return false;
  }
}

/** All registered members, newest first. Empty when no DB. */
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

/** Delete a member row (account deletion). Never throws. */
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
