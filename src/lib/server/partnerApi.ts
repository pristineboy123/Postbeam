import { createHmac, randomBytes } from "node:crypto";
import {
  hashSecret, newSecret, scopeAllowed,
  type PartnerScope,
} from "../partnerApiShared";
export {
  PARTNER_SCOPES, hashSecret, newSecret, scopeAllowed, validScopes,
  verifyWebhookSignature, type PartnerScope,
} from "../partnerApiShared";
import type { NextRequest } from "next/server";
import { getMemberById, type MemberRow } from "./db";
import { ensureScheduledTables, getScheduledSql } from "./scheduled";

let ready: Promise<void> | null = null;
export async function ensurePartnerTables() {
  const sql = getScheduledSql();
  if (!sql) throw new Error("Database is not configured.");
  await ensureScheduledTables(sql);
  if (!ready) {
    ready = (async () => {
      await sql`CREATE TABLE IF NOT EXISTS partner_keys (
        id TEXT PRIMARY KEY, name TEXT NOT NULL, key_hash TEXT UNIQUE NOT NULL,
        key_prefix TEXT NOT NULL, scopes JSONB NOT NULL DEFAULT '[]'::jsonb,
        redirect_uris JSONB NOT NULL DEFAULT '[]'::jsonb,
        rate_limit_per_min INTEGER NOT NULL DEFAULT 120,
        revoked_at TIMESTAMPTZ, last_used_at TIMESTAMPTZ,
        created_at TIMESTAMPTZ NOT NULL DEFAULT now())`;
      await sql`CREATE TABLE IF NOT EXISTS partner_connect_codes (
        code_hash TEXT PRIMARY KEY, partner_id TEXT NOT NULL, member_id TEXT NOT NULL,
        scopes JSONB NOT NULL DEFAULT '[]'::jsonb, redirect_uri TEXT NOT NULL,
        expires_at TIMESTAMPTZ NOT NULL, used_at TIMESTAMPTZ,
        created_at TIMESTAMPTZ NOT NULL DEFAULT now())`;
      await sql`CREATE TABLE IF NOT EXISTS partner_member_tokens (
        id TEXT PRIMARY KEY, partner_id TEXT NOT NULL, member_id TEXT NOT NULL,
        token_hash TEXT UNIQUE NOT NULL, scopes JSONB NOT NULL DEFAULT '[]'::jsonb,
        revoked_at TIMESTAMPTZ, last_used_at TIMESTAMPTZ,
        created_at TIMESTAMPTZ NOT NULL DEFAULT now())`;
      await sql`CREATE INDEX IF NOT EXISTS partner_tokens_member_idx ON partner_member_tokens (member_id, revoked_at)`;
      await sql`CREATE TABLE IF NOT EXISTS api_uploads (
        id TEXT PRIMARY KEY, partner_id TEXT NOT NULL, member_id TEXT NOT NULL,
        pathname TEXT NOT NULL, filename TEXT NOT NULL, size BIGINT NOT NULL,
        content_type TEXT NOT NULL, duration_seconds DOUBLE PRECISION,
        multipart_id TEXT, status TEXT NOT NULL DEFAULT 'pending',
        created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        expires_at TIMESTAMPTZ NOT NULL DEFAULT now() + interval '24 hours',
        completed_at TIMESTAMPTZ)`;
      await sql`CREATE TABLE IF NOT EXISTS api_idempotency (
        partner_id TEXT NOT NULL, member_id TEXT NOT NULL, endpoint TEXT NOT NULL,
        idem_key TEXT NOT NULL, resource_id TEXT NOT NULL, response JSONB NOT NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        PRIMARY KEY (partner_id, member_id, endpoint, idem_key))`;
      await sql`CREATE TABLE IF NOT EXISTS api_rate_buckets (
        partner_id TEXT NOT NULL, member_id TEXT NOT NULL, window_start TIMESTAMPTZ NOT NULL,
        count INTEGER NOT NULL DEFAULT 0,
        PRIMARY KEY (partner_id, member_id, window_start))`;
      await sql`ALTER TABLE scheduled_posts ADD COLUMN IF NOT EXISTS api_partner_id TEXT`;
      await sql`ALTER TABLE scheduled_posts ADD COLUMN IF NOT EXISTS api_callback_url TEXT`;
      await sql`ALTER TABLE scheduled_posts ADD COLUMN IF NOT EXISTS api_webhook_attempts INTEGER NOT NULL DEFAULT 0`;
      await sql`ALTER TABLE scheduled_posts ADD COLUMN IF NOT EXISTS api_webhook_sent_at TIMESTAMPTZ`;
      await sql`ALTER TABLE scheduled_posts ADD COLUMN IF NOT EXISTS api_webhook_next_at TIMESTAMPTZ`;
    })().catch((e) => { ready = null; throw e; });
  }
  await ready;
  return sql;
}

const iso = (v: unknown) => (v instanceof Date ? v.toISOString() : v ? String(v) : null);
const arr = (v: unknown): string[] => (Array.isArray(v) ? v.map(String) : []);

export interface PartnerKeyRow {
  id: string; name: string; keyPrefix: string; scopes: string[];
  redirectUris: string[]; rateLimitPerMin: number;
  revokedAt: string | null; lastUsedAt: string | null; createdAt: string;
}
function mapPartner(r: Record<string, unknown>): PartnerKeyRow {
  return {
    id: String(r.id), name: String(r.name), keyPrefix: String(r.key_prefix),
    scopes: arr(r.scopes), redirectUris: arr(r.redirect_uris),
    rateLimitPerMin: Number(r.rate_limit_per_min ?? 120),
    revokedAt: iso(r.revoked_at), lastUsedAt: iso(r.last_used_at),
    createdAt: iso(r.created_at) ?? "",
  };
}

export async function listPartnerKeys(): Promise<PartnerKeyRow[]> {
  const sql = await ensurePartnerTables();
  const rows = (await sql`SELECT * FROM partner_keys ORDER BY created_at DESC`) as Array<Record<string, unknown>>;
  return rows.map(mapPartner);
}

export async function createPartnerKey(input: {
  name: string; scopes: PartnerScope[]; redirectUris: string[]; rateLimitPerMin: number;
}): Promise<{ partner: PartnerKeyRow; key: string }> {
  const sql = await ensurePartnerTables();
  const key = newSecret("pbp");
  const id = `partner_${randomBytes(8).toString("hex")}`;
  const rows = (await sql`
    INSERT INTO partner_keys (id, name, key_hash, key_prefix, scopes, redirect_uris, rate_limit_per_min)
    VALUES (${id}, ${input.name}, ${hashSecret(key)}, ${key.slice(0, 12)},
      ${JSON.stringify(input.scopes)}::jsonb, ${JSON.stringify(input.redirectUris)}::jsonb,
      ${input.rateLimitPerMin})
    RETURNING *`) as Array<Record<string, unknown>>;
  return { partner: mapPartner(rows[0]), key };
}

export async function revokePartnerKey(id: string): Promise<boolean> {
  const sql = await ensurePartnerTables();
  const rows = (await sql`
    UPDATE partner_keys SET revoked_at = now() WHERE id = ${id} AND revoked_at IS NULL RETURNING id`) as unknown[];
  if (rows.length) {
    await sql`UPDATE partner_member_tokens SET revoked_at = now() WHERE partner_id = ${id} AND revoked_at IS NULL`;
  }
  return rows.length > 0;
}

export async function getPartnerById(id: string): Promise<PartnerKeyRow | null> {
  const sql = await ensurePartnerTables();
  const rows = (await sql`SELECT * FROM partner_keys WHERE id = ${id} AND revoked_at IS NULL LIMIT 1`) as Array<Record<string, unknown>>;
  return rows[0] ? mapPartner(rows[0]) : null;
}

export async function createConnectCode(input: {
  partnerId: string; memberId: string; scopes: PartnerScope[]; redirectUri: string;
}): Promise<string> {
  const sql = await ensurePartnerTables();
  const code = newSecret("pbc");
  await sql`
    INSERT INTO partner_connect_codes (code_hash, partner_id, member_id, scopes, redirect_uri, expires_at)
    VALUES (${hashSecret(code)}, ${input.partnerId}, ${input.memberId},
      ${JSON.stringify(input.scopes)}::jsonb, ${input.redirectUri}, now() + interval '10 minutes')`;
  return code;
}

/** Exchange a one-time approval code (partner key required) for a member token. */
export async function exchangeConnectCode(partnerKey: string, code: string, redirectUri: string) {
  const sql = await ensurePartnerTables();
  const partners = (await sql`
    SELECT * FROM partner_keys WHERE key_hash = ${hashSecret(partnerKey)} AND revoked_at IS NULL LIMIT 1`) as Array<Record<string, unknown>>;
  if (!partners[0]) return null;
  const partner = mapPartner(partners[0]);
  const claimed = (await sql`
    UPDATE partner_connect_codes SET used_at = now()
    WHERE code_hash = ${hashSecret(code)} AND partner_id = ${partner.id}
      AND redirect_uri = ${redirectUri} AND used_at IS NULL AND expires_at > now()
    RETURNING member_id, scopes`) as Array<Record<string, unknown>>;
  if (!claimed[0]) return null;
  const memberId = String(claimed[0].member_id);
  const scopes = arr(claimed[0].scopes).filter((s) => partner.scopes.includes(s));
  const token = newSecret("pbm");
  await sql`
    INSERT INTO partner_member_tokens (id, partner_id, member_id, token_hash, scopes)
    VALUES (${`tok_${randomBytes(8).toString("hex")}`}, ${partner.id}, ${memberId},
      ${hashSecret(token)}, ${JSON.stringify(scopes)}::jsonb)`;
  await sql`UPDATE partner_keys SET last_used_at = now() WHERE id = ${partner.id}`;
  const member = await getMemberById(memberId).catch(() => null);
  return { token, scopes, partner, member };
}

export interface PartnerAuth {
  partner: PartnerKeyRow;
  member: MemberRow;
  memberId: string;
  scopes: string[];
  tokenHash: string;
}

export type PartnerAuthResult =
  | { ok: true; auth: PartnerAuth }
  | { ok: false; status: number; code: string; error: string };

export async function authenticatePartner(
  request: NextRequest,
  needed: PartnerScope,
): Promise<PartnerAuthResult> {
  const partnerKey = request.headers.get("x-postbeam-partner-key")?.trim() ?? "";
  const bearer = request.headers.get("authorization")?.replace(/^Bearer\s+/i, "").trim() ?? "";
  if (!partnerKey || !bearer) {
    return { ok: false, status: 401, code: "unauthorized", error: "Send X-Postbeam-Partner-Key and Authorization: Bearer <member token>." };
  }
  const sql = await ensurePartnerTables();
  const rows = (await sql`
    SELECT p.*, t.member_id, t.scopes AS token_scopes, t.id AS token_id
    FROM partner_keys p
    JOIN partner_member_tokens t ON t.partner_id = p.id
    WHERE p.key_hash = ${hashSecret(partnerKey)} AND p.revoked_at IS NULL
      AND t.token_hash = ${hashSecret(bearer)} AND t.revoked_at IS NULL
    LIMIT 1`) as Array<Record<string, unknown>>;
  if (!rows[0]) {
    return { ok: false, status: 401, code: "unauthorized", error: "Partner key or member token is invalid or revoked." };
  }
  const partner = mapPartner(rows[0]);
  const scopes = arr(rows[0].token_scopes).filter((s) => partner.scopes.includes(s));
  if (!scopeAllowed(scopes, needed)) {
    return { ok: false, status: 403, code: "insufficient_scope", error: `This token does not have the ${needed} scope.` };
  }
  const memberId = String(rows[0].member_id);
  // Rate limit: fixed 1-minute bucket per partner+member.
  const bucket = (await sql`
    INSERT INTO api_rate_buckets (partner_id, member_id, window_start, count)
    VALUES (${partner.id}, ${memberId}, date_trunc('minute', now()), 1)
    ON CONFLICT (partner_id, member_id, window_start)
    DO UPDATE SET count = api_rate_buckets.count + 1
    RETURNING count`) as Array<{ count: number }>;
  if (Number(bucket[0]?.count ?? 0) > partner.rateLimitPerMin) {
    return { ok: false, status: 429, code: "rate_limited", error: `Rate limit exceeded (${partner.rateLimitPerMin} requests/minute). Retry after a minute.` };
  }
  const member = await getMemberById(memberId).catch(() => null);
  if (!member) return { ok: false, status: 401, code: "unauthorized", error: "Member account no longer exists." };
  if (member.blocked) return { ok: false, status: 403, code: "account_suspended", error: "This Postbeam account is suspended." };
  await sql`UPDATE partner_keys SET last_used_at = now() WHERE id = ${partner.id}`.catch(() => undefined);
  await sql`UPDATE partner_member_tokens SET last_used_at = now() WHERE id = ${String(rows[0].token_id)}`.catch(() => undefined);
  return { ok: true, auth: { partner, member, memberId, scopes, tokenHash: hashSecret(bearer) } };
}

export async function listMemberPartnerTokens(memberId: string) {
  const sql = await ensurePartnerTables();
  const rows = (await sql`
    SELECT t.id, t.scopes, t.created_at, t.last_used_at, p.name AS partner_name
    FROM partner_member_tokens t JOIN partner_keys p ON p.id = t.partner_id
    WHERE t.member_id = ${memberId} AND t.revoked_at IS NULL
    ORDER BY t.created_at DESC`) as Array<Record<string, unknown>>;
  return rows.map((r) => ({
    id: String(r.id), partnerName: String(r.partner_name), scopes: arr(r.scopes),
    createdAt: iso(r.created_at), lastUsedAt: iso(r.last_used_at),
  }));
}

export async function revokeMemberPartnerToken(memberId: string, tokenId: string): Promise<boolean> {
  const sql = await ensurePartnerTables();
  const rows = (await sql`
    UPDATE partner_member_tokens SET revoked_at = now()
    WHERE id = ${tokenId} AND member_id = ${memberId} AND revoked_at IS NULL RETURNING id`) as unknown[];
  return rows.length > 0;
}

// ---- Idempotency ----
export async function idempotentReplay(
  auth: PartnerAuth, endpoint: string, key: string | null,
): Promise<Record<string, unknown> | null> {
  if (!key) return null;
  const sql = await ensurePartnerTables();
  const rows = (await sql`
    SELECT response FROM api_idempotency
    WHERE partner_id = ${auth.partner.id} AND member_id = ${auth.memberId}
      AND endpoint = ${endpoint} AND idem_key = ${key} LIMIT 1`) as Array<{ response: Record<string, unknown> }>;
  return rows[0]?.response ?? null;
}
export async function idempotentStore(
  auth: PartnerAuth, endpoint: string, key: string | null,
  resourceId: string, response: Record<string, unknown>,
): Promise<void> {
  if (!key) return;
  const sql = await ensurePartnerTables();
  await sql`
    INSERT INTO api_idempotency (partner_id, member_id, endpoint, idem_key, resource_id, response)
    VALUES (${auth.partner.id}, ${auth.memberId}, ${endpoint}, ${key}, ${resourceId},
      ${JSON.stringify(response)}::jsonb)
    ON CONFLICT DO NOTHING`.catch(() => undefined);
}

// ---- Uploads ----
export interface ApiUploadRow {
  id: string; pathname: string; filename: string; size: number;
  contentType: string; durationSeconds: number | null;
  multipartId: string | null; status: string; expiresAt: string | null;
}
function mapUpload(r: Record<string, unknown>): ApiUploadRow {
  return {
    id: String(r.id), pathname: String(r.pathname), filename: String(r.filename),
    size: Number(r.size), contentType: String(r.content_type),
    durationSeconds: r.duration_seconds != null ? Number(r.duration_seconds) : null,
    multipartId: r.multipart_id ? String(r.multipart_id) : null,
    status: String(r.status), expiresAt: iso(r.expires_at),
  };
}
export async function createApiUpload(input: {
  auth: PartnerAuth; pathname: string; filename: string; size: number;
  contentType: string; durationSeconds: number | null; multipartId: string | null;
}): Promise<ApiUploadRow> {
  const sql = await ensurePartnerTables();
  const id = `upl_${randomBytes(10).toString("hex")}`;
  const rows = (await sql`
    INSERT INTO api_uploads (id, partner_id, member_id, pathname, filename, size, content_type, duration_seconds, multipart_id)
    VALUES (${id}, ${input.auth.partner.id}, ${input.auth.memberId}, ${input.pathname},
      ${input.filename}, ${input.size}, ${input.contentType}, ${input.durationSeconds}, ${input.multipartId})
    RETURNING *`) as Array<Record<string, unknown>>;
  return mapUpload(rows[0]);
}
export async function getApiUpload(auth: PartnerAuth, id: string): Promise<ApiUploadRow | null> {
  const sql = await ensurePartnerTables();
  const rows = (await sql`
    SELECT * FROM api_uploads WHERE id = ${id} AND partner_id = ${auth.partner.id}
      AND member_id = ${auth.memberId} LIMIT 1`) as Array<Record<string, unknown>>;
  return rows[0] ? mapUpload(rows[0]) : null;
}
export async function markApiUpload(auth: PartnerAuth, id: string, status: string): Promise<void> {
  const sql = await ensurePartnerTables();
  await sql`
    UPDATE api_uploads SET status = ${status},
      completed_at = CASE WHEN ${status} = 'completed' THEN now() ELSE completed_at END
    WHERE id = ${id} AND partner_id = ${auth.partner.id} AND member_id = ${auth.memberId}`;
}

/** Send due status webhooks (terminal/manual posts with a callback URL). */
export async function processApiWebhooks(limit = 10): Promise<number> {
  const sql = await ensurePartnerTables().catch(() => null);
  if (!sql) return 0;
  const rows = (await sql`
    SELECT id, member_id, status, results, error, scheduled_at, published_at,
      api_callback_url, api_webhook_attempts
    FROM scheduled_posts
    WHERE api_callback_url IS NOT NULL AND api_webhook_sent_at IS NULL
      AND api_webhook_attempts < 5
      AND (api_webhook_next_at IS NULL OR api_webhook_next_at <= now())
      AND (status IN ('posted', 'manual')
        OR (status = 'failed' AND attempts >= 5)
        OR results->'facebook'->>'manual' = 'pending')
    ORDER BY updated_at ASC LIMIT ${limit}`.catch(() => [])) as Array<Record<string, unknown>>;
  let sent = 0;
  for (const row of rows) {
    const payload = {
      event: "post.status",
      postId: String(row.id),
      status: String(row.status),
      results: row.results ?? {},
      error: row.error ?? null,
      scheduledAt: iso(row.scheduled_at),
      publishedAt: iso(row.published_at),
    };
    const body = JSON.stringify(payload);
    // Signed with the member token hash on file for this partner+member is
    // not knowable to CutX, so sign with a per-post derivation CutX can
    // verify from its member token: HMAC(memberToken, body) is checked by
    // CutX; we store only hashes, therefore we sign with the token hash
    // and document verification as HMAC(sha256(memberToken), body).
    const tokens = (await sql`
      SELECT token_hash FROM partner_member_tokens
      WHERE member_id = ${String(row.member_id)} AND revoked_at IS NULL
      ORDER BY created_at DESC LIMIT 1`.catch(() => [])) as Array<{ token_hash: string }>;
    const signature = createHmac("sha256", tokens[0]?.token_hash ?? "")
      .update(body).digest("hex");
    let ok = false;
    try {
      const res = await fetch(String(row.api_callback_url), {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-postbeam-signature": `sha256=${signature}`,
          "x-postbeam-event": "post.status",
        },
        body,
        signal: AbortSignal.timeout(10_000),
      });
      ok = res.ok;
    } catch { ok = false; }
    if (ok) {
      sent++;
      await sql`UPDATE scheduled_posts SET api_webhook_sent_at = now() WHERE id = ${String(row.id)}`.catch(() => undefined);
    } else {
      const attempts = Number(row.api_webhook_attempts ?? 0) + 1;
      await sql`
        UPDATE scheduled_posts SET api_webhook_attempts = ${attempts},
          api_webhook_next_at = now() + make_interval(mins => ${Math.min(60, 2 ** attempts)})
        WHERE id = ${String(row.id)}`.catch(() => undefined);
    }
  }
  return sent;
}
