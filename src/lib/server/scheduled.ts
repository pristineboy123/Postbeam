import { neon, type NeonQueryFunction } from "@neondatabase/serverless";
import type { PlatformId, PostStatus, PublishResult, ScheduledPost } from "../types";
import { parseTikTokOptions, type TikTokPostOptions } from "../tiktokOptions";
import { parseYouTubeOptions, type YouTubePostOptions } from "../youtubeOptions";
import { sealPayload, unsealPayload } from "./oauthShared";
import { derivePostStatus } from "../postStatus";

export type ConnectionPlatform = "youtube" | "tiktok" | "meta" | "instagram" | "linkedin";

export interface ScheduledPostRow {
  id: string;
  memberId: string;
  title: string;
  caption: string;
  firstComment: string | null;
  platforms: PlatformId[];
  status: string;
  scheduledAt: string;
  videoPathname: string | null;
  videoName: string | null;
  videoSize: number | null;
  videoType: string | null;
  thumbnailPathname: string | null;
  thumbnailName: string | null;
  thumbnailSize: number | null;
  thumbnailType: string | null;
  tiktokOptions: TikTokPostOptions | null;
  youtubeOptions: YouTubePostOptions | null;
  attempts: number;
  facebookDestination: "page" | "profile" | null;
  manualExpiresAt: string | null;
  results: Record<string, PublishResult>;
  error: string | null;
  createdAt: string;
  publishedAt: string | null;
}

function databaseUrl(): string {
  const clean = (v: string | undefined) => v?.trim().replace(/^["']|["']$/g, "") ?? "";
  return clean(process.env.DATABASE_URL) || clean(process.env.POSTGRES_URL);
}

let cachedSql: NeonQueryFunction<false, false> | null = null;
let ready: Promise<void> | null = null;

export function getScheduledSql(): NeonQueryFunction<false, false> | null {
  const url = databaseUrl();
  if (!url) return null;
  if (!cachedSql) cachedSql = neon(url);
  return cachedSql;
}

export async function ensureScheduledTables(
  sql: NeonQueryFunction<false, false>,
): Promise<void> {
  if (!ready) {
    ready = (async () => {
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
        CREATE TABLE IF NOT EXISTS scheduled_posts (
          id TEXT PRIMARY KEY,
          member_id TEXT NOT NULL,
          title TEXT NOT NULL,
          caption TEXT NOT NULL DEFAULT '',
          first_comment TEXT,
          platforms JSONB NOT NULL DEFAULT '[]'::jsonb,
          status TEXT NOT NULL DEFAULT 'scheduled',
          scheduled_at TIMESTAMPTZ NOT NULL,
          video_pathname TEXT,
          video_name TEXT,
          video_size BIGINT,
          video_type TEXT,
          attempts INTEGER NOT NULL DEFAULT 0,
          next_attempt_at TIMESTAMPTZ,
          locked_at TIMESTAMPTZ,
          results JSONB NOT NULL DEFAULT '{}'::jsonb,
          error TEXT,
          dry_run BOOLEAN NOT NULL DEFAULT false,
          created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
          updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
          published_at TIMESTAMPTZ
        )`;
      await sql`ALTER TABLE scheduled_posts ADD COLUMN IF NOT EXISTS thumbnail_pathname TEXT`;
      await sql`ALTER TABLE scheduled_posts ADD COLUMN IF NOT EXISTS thumbnail_name TEXT`;
      await sql`ALTER TABLE scheduled_posts ADD COLUMN IF NOT EXISTS thumbnail_size BIGINT`;
      await sql`ALTER TABLE scheduled_posts ADD COLUMN IF NOT EXISTS thumbnail_type TEXT`;
      await sql`ALTER TABLE scheduled_posts ADD COLUMN IF NOT EXISTS tiktok_options JSONB`;
      await sql`ALTER TABLE scheduled_posts ADD COLUMN IF NOT EXISTS youtube_options JSONB`;
      await sql`ALTER TABLE scheduled_posts ADD COLUMN IF NOT EXISTS facebook_destination TEXT`;
      await sql`ALTER TABLE scheduled_posts ADD COLUMN IF NOT EXISTS manual_expires_at TIMESTAMPTZ`;
      await sql`ALTER TABLE scheduled_posts ADD COLUMN IF NOT EXISTS api_partner_id TEXT`;
      await sql`ALTER TABLE scheduled_posts ADD COLUMN IF NOT EXISTS api_callback_url TEXT`;
      await sql`ALTER TABLE scheduled_posts ADD COLUMN IF NOT EXISTS api_webhook_attempts INTEGER NOT NULL DEFAULT 0`;
      await sql`ALTER TABLE scheduled_posts ADD COLUMN IF NOT EXISTS api_webhook_sent_at TIMESTAMPTZ`;
      await sql`ALTER TABLE scheduled_posts ADD COLUMN IF NOT EXISTS api_webhook_next_at TIMESTAMPTZ`;
      await sql`CREATE INDEX IF NOT EXISTS scheduled_posts_due_idx ON scheduled_posts (status, scheduled_at)`;
      await sql`CREATE INDEX IF NOT EXISTS scheduled_posts_member_idx ON scheduled_posts (member_id, scheduled_at DESC)`;
      await sql`
        CREATE TABLE IF NOT EXISTS scheduler_state (
          id INTEGER PRIMARY KEY,
          last_run_at TIMESTAMPTZ,
          last_result TEXT
        )`;
    })().catch((e) => { ready = null; throw e; });
  }
  return ready;
}

const SEAL_LABEL = "postbeam-db-connection-v1";

export async function savePlatformConnection(
  memberId: string,
  platform: ConnectionPlatform,
  connection: unknown,
  accountLabel?: string,
): Promise<boolean> {
  const sql = getScheduledSql();
  if (!sql || !memberId) return false;
  try {
    await ensureScheduledTables(sql);
    const sealed = await sealPayload(SEAL_LABEL, "", connection);
    await sql`
      INSERT INTO platform_connections (member_id, platform, sealed, account_label, updated_at)
      VALUES (${memberId}, ${platform}, ${sealed}, ${accountLabel ?? null}, now())
      ON CONFLICT (member_id, platform)
      DO UPDATE SET sealed = EXCLUDED.sealed, account_label = EXCLUDED.account_label, updated_at = now()`;
    return true;
  } catch (e) {
    console.error("[postbeam] savePlatformConnection failed:", e instanceof Error ? e.message : "unknown");
    return false;
  }
}

export async function loadPlatformConnection<T>(
  memberId: string,
  platform: ConnectionPlatform,
): Promise<T | null> {
  const sql = getScheduledSql();
  if (!sql) return null;
  await ensureScheduledTables(sql);
  const rows = (await sql`
    SELECT sealed FROM platform_connections
    WHERE member_id = ${memberId} AND platform = ${platform} LIMIT 1`) as Array<{ sealed: string }>;
  if (!rows[0]) return null;
  return unsealPayload<T>(SEAL_LABEL, "", rows[0].sealed);
}

export async function deletePlatformConnection(
  memberId: string,
  platform: ConnectionPlatform,
): Promise<void> {
  const sql = getScheduledSql();
  if (!sql || !memberId) return;
  await ensureScheduledTables(sql).catch(() => undefined);
  await sql`DELETE FROM platform_connections WHERE member_id = ${memberId} AND platform = ${platform}`.catch(() => undefined);
}

export async function listConnectedPlatforms(memberId: string): Promise<ConnectionPlatform[]> {
  const sql = getScheduledSql();
  if (!sql) return [];
  await ensureScheduledTables(sql);
  const rows = (await sql`
    SELECT platform FROM platform_connections WHERE member_id = ${memberId}`) as Array<{ platform: string }>;
  return rows.map((r) => r.platform as ConnectionPlatform);
}

function iso(v: unknown): string {
  return v instanceof Date ? v.toISOString() : String(v ?? "");
}

function mapRow(row: Record<string, unknown>): ScheduledPostRow {
  return {
    id: String(row.id),
    memberId: String(row.member_id),
    title: String(row.title ?? ""),
    caption: String(row.caption ?? ""),
    firstComment: row.first_comment ? String(row.first_comment) : null,
    platforms: (Array.isArray(row.platforms) ? row.platforms : []) as PlatformId[],
    status: String(row.status ?? "scheduled"),
    scheduledAt: iso(row.scheduled_at),
    videoPathname: row.video_pathname ? String(row.video_pathname) : null,
    videoName: row.video_name ? String(row.video_name) : null,
    videoSize: row.video_size != null ? Number(row.video_size) : null,
    videoType: row.video_type ? String(row.video_type) : null,
    thumbnailPathname: row.thumbnail_pathname ? String(row.thumbnail_pathname) : null,
    thumbnailName: row.thumbnail_name ? String(row.thumbnail_name) : null,
    thumbnailSize: row.thumbnail_size != null ? Number(row.thumbnail_size) : null,
    thumbnailType: row.thumbnail_type ? String(row.thumbnail_type) : null,
    tiktokOptions: parseTikTokOptions(row.tiktok_options),
    youtubeOptions: parseYouTubeOptions(row.youtube_options),
    attempts: Number(row.attempts ?? 0),
    facebookDestination: row.facebook_destination === "profile" || row.facebook_destination === "page" ? row.facebook_destination : null,
    manualExpiresAt: row.manual_expires_at ? iso(row.manual_expires_at) : null,
    results: (row.results && typeof row.results === "object" ? row.results : {}) as ScheduledPostRow["results"],
    error: row.error ? String(row.error) : null,
    createdAt: iso(row.created_at),
    publishedAt: row.published_at ? iso(row.published_at) : null,
  };
}

export function toClientPost(row: ScheduledPostRow): ScheduledPost {
  // Results win over the scheduler's internal retry state: a post that
  // already landed on YouTube/Instagram (or awaits a Facebook manual
  // share) must never display Failed/Publishing between retries.
  const status: PostStatus = derivePostStatus(row.status, row.results);
  return {
    id: row.id,
    title: row.title,
    caption: row.caption,
    firstComment: row.firstComment ?? undefined,
    platforms: row.platforms,
    status,
    scheduledAt: row.scheduledAt,
    createdAt: row.createdAt,
    videoName: row.videoName,
    videoSize: row.videoSize,
    server: true,
    publishError: row.error ?? undefined,
    publishResults: row.results,
    facebookDestination: row.facebookDestination,
    youtubeOptions: row.youtubeOptions,
    manualExpiresAt: row.manualExpiresAt,
    coverUrl: row.thumbnailPathname ? `/api/posts/${row.id}/thumbnail` : null,
  };
}

export async function createScheduledPost(input: {
  id: string;
  memberId: string;
  title: string;
  caption: string;
  firstComment?: string | null;
  platforms: PlatformId[];
  scheduledAt: string;
  videoPathname: string;
  videoName: string;
  videoSize: number;
  videoType: string;
  thumbnailPathname?: string | null;
  thumbnailName?: string | null;
  thumbnailSize?: number | null;
  thumbnailType?: string | null;
  tiktokOptions?: TikTokPostOptions | null;
  youtubeOptions?: YouTubePostOptions | null;
  facebookDestination?: "page" | "profile" | null;
  status?: "scheduled" | "manual" | "draft";
  results?: Record<string, PublishResult>;
  manualExpiresAt?: string | null;
  apiPartnerId?: string | null;
  apiCallbackUrl?: string | null;
}): Promise<ScheduledPostRow> {
  const sql = getScheduledSql();
  if (!sql) throw new Error("Database is not configured.");
  await ensureScheduledTables(sql);
  const rows = (await sql`
    INSERT INTO scheduled_posts
      (id, member_id, title, caption, first_comment, platforms, status, scheduled_at,
       video_pathname, video_name, video_size, video_type,
       thumbnail_pathname, thumbnail_name, thumbnail_size, thumbnail_type, tiktok_options, youtube_options,
       facebook_destination, results, manual_expires_at, api_partner_id, api_callback_url)
    VALUES (${input.id}, ${input.memberId}, ${input.title}, ${input.caption},
      ${input.firstComment ?? null}, ${JSON.stringify(input.platforms)}::jsonb, ${input.status ?? "scheduled"},
      ${input.scheduledAt}, ${input.videoPathname}, ${input.videoName}, ${input.videoSize}, ${input.videoType},
      ${input.thumbnailPathname ?? null}, ${input.thumbnailName ?? null},
      ${input.thumbnailSize ?? null}, ${input.thumbnailType ?? null},
      ${input.tiktokOptions ? JSON.stringify(input.tiktokOptions) : null}::jsonb,
      ${input.youtubeOptions ? JSON.stringify(input.youtubeOptions) : null}::jsonb,
      ${input.facebookDestination ?? null},
      ${JSON.stringify(input.results ?? {})}::jsonb,
      ${input.manualExpiresAt ?? null}, ${input.apiPartnerId ?? null},
      ${input.apiCallbackUrl ?? null})
    RETURNING *`) as Array<Record<string, unknown>>;
  return mapRow(rows[0]);
}

export async function listScheduledPosts(memberId: string): Promise<ScheduledPostRow[]> {
  const sql = getScheduledSql();
  if (!sql) return [];
  await ensureScheduledTables(sql);
  const rows = (await sql`
    SELECT * FROM scheduled_posts WHERE member_id = ${memberId}
    ORDER BY scheduled_at DESC LIMIT 200`) as Array<Record<string, unknown>>;
  return rows.map(mapRow);
}

export async function countScheduledInMonth(memberId: string, when: Date): Promise<number> {
  const sql = getScheduledSql();
  if (!sql) return 0;
  await ensureScheduledTables(sql);
  const start = new Date(Date.UTC(when.getUTCFullYear(), when.getUTCMonth(), 1)).toISOString();
  const end = new Date(Date.UTC(when.getUTCFullYear(), when.getUTCMonth() + 1, 1)).toISOString();
  const rows = (await sql`
    SELECT count(*)::int AS n FROM scheduled_posts
    WHERE member_id = ${memberId} AND scheduled_at >= ${start} AND scheduled_at < ${end}
      AND status IN ('scheduled','publishing','posted')`) as Array<{ n: number }>;
  return Number(rows[0]?.n ?? 0);
}

export async function updateScheduledPost(
  memberId: string,
  id: string,
  changes: { title?: string; caption?: string; scheduledAt?: string; platforms?: PlatformId[] },
): Promise<ScheduledPostRow | null> {
  const sql = getScheduledSql();
  if (!sql) return null;
  await ensureScheduledTables(sql);
  const existing = (await sql`
    SELECT * FROM scheduled_posts WHERE id = ${id} AND member_id = ${memberId} LIMIT 1`) as Array<Record<string, unknown>>;
  if (!existing[0]) return null;
  const cur = mapRow(existing[0]);
  if (cur.status !== "scheduled" && cur.status !== "failed") return cur;
  const rows = (await sql`
    UPDATE scheduled_posts SET
      title = ${changes.title ?? cur.title},
      caption = ${changes.caption ?? cur.caption},
      scheduled_at = ${changes.scheduledAt ?? cur.scheduledAt},
      platforms = ${JSON.stringify(changes.platforms ?? cur.platforms)}::jsonb,
      status = 'scheduled', attempts = 0, next_attempt_at = NULL, error = NULL,
      updated_at = now()
    WHERE id = ${id} AND member_id = ${memberId}
    RETURNING *`) as Array<Record<string, unknown>>;
  return rows[0] ? mapRow(rows[0]) : null;
}

export async function deleteScheduledPost(memberId: string, id: string): Promise<ScheduledPostRow | null> {
  const sql = getScheduledSql();
  if (!sql) return null;
  await ensureScheduledTables(sql);
  const rows = (await sql`
    DELETE FROM scheduled_posts WHERE id = ${id} AND member_id = ${memberId}
    RETURNING *`) as Array<Record<string, unknown>>;
  return rows[0] ? mapRow(rows[0]) : null;
}

/** Atomically claim up to `limit` due posts (scheduled, or failed awaiting retry, or stale publishing). */
export async function claimDuePosts(limit = 3): Promise<Array<ScheduledPostRow & { dryRun: boolean }>> {
  const sql = getScheduledSql();
  if (!sql) return [];
  await ensureScheduledTables(sql);
  const rows = (await sql`
    UPDATE scheduled_posts SET status = 'publishing', locked_at = now(), updated_at = now()
    WHERE id IN (
      SELECT id FROM scheduled_posts
      WHERE scheduled_at <= now()
        AND (
          status = 'scheduled'
          OR (status = 'failed' AND attempts < 5 AND (next_attempt_at IS NULL OR next_attempt_at <= now()))
          OR (status = 'publishing' AND locked_at < now() - interval '15 minutes')
        )
      ORDER BY scheduled_at ASC
      LIMIT ${limit}
      FOR UPDATE SKIP LOCKED
    )
    RETURNING *`) as Array<Record<string, unknown>>;
  return rows.map((r) => ({ ...mapRow(r), dryRun: Boolean(r.dry_run) }));
}

export async function finishScheduledPost(
  id: string,
  outcome: {
    status: "posted" | "failed" | "manual";
    manualExpiresAt?: string | null;
    results: ScheduledPostRow["results"];
    error: string | null;
    attempts: number;
    nextAttemptAt: string | null;
    clearVideo?: boolean;
  },
): Promise<void> {
  const sql = getScheduledSql();
  if (!sql) return;
  await ensureScheduledTables(sql);
  await sql`
    UPDATE scheduled_posts SET
      status = ${outcome.status},
      results = ${JSON.stringify(outcome.results)}::jsonb,
      error = ${outcome.error},
      attempts = ${outcome.attempts},
      next_attempt_at = ${outcome.nextAttemptAt},
      locked_at = NULL,
      video_pathname = CASE WHEN ${outcome.clearVideo ?? false} THEN NULL ELSE video_pathname END,
      manual_expires_at = ${outcome.manualExpiresAt ?? null},
      published_at = CASE WHEN ${outcome.status} = 'posted' THEN now() ELSE published_at END,
      updated_at = now()
    WHERE id = ${id}`;
}

export async function recordSchedulerRun(result: string): Promise<void> {
  const sql = getScheduledSql();
  if (!sql) return;
  await ensureScheduledTables(sql).catch(() => undefined);
  await sql`
    INSERT INTO scheduler_state (id, last_run_at, last_result)
    VALUES (1, now(), ${result.slice(0, 500)})
    ON CONFLICT (id) DO UPDATE SET last_run_at = now(), last_result = EXCLUDED.last_result`
    .catch(() => undefined);
}

/** Insert a harmless due dry-run record (no platforms, never publishes) for scheduler verification. */
export async function createDryRunPost(): Promise<string | null> {
  const sql = getScheduledSql();
  if (!sql) return null;
  await ensureScheduledTables(sql);
  const id = `dry_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  await sql`
    INSERT INTO scheduled_posts (id, member_id, title, platforms, status, scheduled_at, dry_run)
    VALUES (${id}, 'system-selftest', 'Scheduler self-test', '[]'::jsonb, 'scheduled', now() - interval '1 minute', true)`;
  return id;
}

/** Cooldown gate for the public due-only ping: true at most once per `seconds`. */
export async function tryAcquireSchedulerSlot(seconds = 45): Promise<boolean> {
  const sql = getScheduledSql();
  if (!sql) return false;
  await ensureScheduledTables(sql);
  const rows = (await sql`
    INSERT INTO scheduler_state (id, last_run_at, last_result)
    VALUES (1, now(), 'ping')
    ON CONFLICT (id) DO UPDATE SET last_run_at = now()
    WHERE scheduler_state.last_run_at IS NULL
       OR scheduler_state.last_run_at < now() - make_interval(secs => ${seconds})
    RETURNING id`) as unknown[];
  return rows.length > 0;
}

export async function hasDuePosts(): Promise<boolean> {
  const sql = getScheduledSql();
  if (!sql) return false;
  await ensureScheduledTables(sql);
  const rows = (await sql`
    SELECT 1 AS x FROM scheduled_posts
    WHERE scheduled_at <= now()
      AND (status = 'scheduled'
        OR (status = 'failed' AND attempts < 5 AND (next_attempt_at IS NULL OR next_attempt_at <= now()))
        OR (status = 'publishing' AND locked_at < now() - interval '15 minutes'))
    LIMIT 1`) as unknown[];
  return rows.length > 0;
}

export async function getScheduledPost(memberId: string, id: string): Promise<ScheduledPostRow | null> {
  const sql = getScheduledSql();
  if (!sql) return null;
  await ensureScheduledTables(sql);
  const rows = (await sql`
    SELECT * FROM scheduled_posts WHERE id = ${id} AND member_id = ${memberId} LIMIT 1`) as Array<Record<string, unknown>>;
  return rows[0] ? mapRow(rows[0]) : null;
}

/** Resolve a pending manual share exactly once (idempotent). */
export async function resolveManualShare(
  memberId: string,
  id: string,
  next: "shared" | "dismissed" | "expired",
): Promise<ScheduledPostRow | null> {
  const { transitionManualResult, statusAfterManualResolution } = await import("../facebookDestination");
  const sql = getScheduledSql();
  if (!sql) return null;
  await ensureScheduledTables(sql);
  const rows = (await sql`
    SELECT * FROM scheduled_posts WHERE id = ${id} AND member_id = ${memberId} LIMIT 1`) as Array<Record<string, unknown>>;
  if (!rows[0]) return null;
  const cur = mapRow(rows[0]);
  if (cur.results.facebook?.manual !== "pending") return cur;
  const results = { ...cur.results, facebook: transitionManualResult(cur.results.facebook, next) };
  const status = statusAfterManualResolution(results);
  const updated = (await sql`
    UPDATE scheduled_posts SET status = ${status}, results = ${JSON.stringify(results)}::jsonb,
      manual_expires_at = NULL, video_pathname = NULL,
      error = NULL, updated_at = now(),
      published_at = CASE WHEN ${status} = 'posted' THEN now() ELSE published_at END
    WHERE id = ${id} AND member_id = ${memberId}
      AND results->'facebook'->>'manual' = 'pending'
    RETURNING *`) as Array<Record<string, unknown>>;
  return updated[0] ? mapRow(updated[0]) : getScheduledPost(memberId, id);
}

/** Manual packages past expiry, for cleanup by the scheduler. */
export async function listExpiredManualShares(limit = 20): Promise<ScheduledPostRow[]> {
  const sql = getScheduledSql();
  if (!sql) return [];
  await ensureScheduledTables(sql);
  const rows = (await sql`
    SELECT * FROM scheduled_posts
    WHERE status = 'manual' AND manual_expires_at IS NOT NULL AND manual_expires_at <= now()
    ORDER BY manual_expires_at ASC LIMIT ${limit}`) as Array<Record<string, unknown>>;
  return rows.map(mapRow);
}

/**
 * Stored paths a live post still needs — the cleanup guard. Kept only
 * while scheduled, publishing, failed-but-retrying (attempts < 5), or a
 * Facebook manual-share package is pending. Posted/finally-failed rows
 * never guard a file, so finished uploads always free their space.
 * Drafts hold no stored file (they are local until scheduled/posted).
 */
export async function listReferencedStoredPaths(): Promise<Set<string>> {
  const sql = getScheduledSql();
  if (!sql) return new Set();
  await ensureScheduledTables(sql);
  const rows = (await sql`
    SELECT
      CASE WHEN status IN ('scheduled', 'publishing', 'manual', 'draft')
        OR (status = 'failed' AND attempts < 5)
        OR results->'facebook'->>'manual' = 'pending'
        THEN video_pathname ELSE NULL END AS video_pathname,
      thumbnail_pathname
    FROM scheduled_posts
    WHERE video_pathname IS NOT NULL OR thumbnail_pathname IS NOT NULL`) as Array<{
    video_pathname: string | null;
    thumbnail_pathname: string | null;
  }>;
  const paths = new Set<string>();
  for (const row of rows) {
    if (row.video_pathname) paths.add(row.video_pathname);
    if (row.thumbnail_pathname) paths.add(row.thumbnail_pathname);
  }
  return paths;
}

/**
 * Atomically detach stored files from finished posts (posted, or failed
 * with retries exhausted and no manual package pending) so cleanup can
 * delete them immediately, whatever their age. Returns detached paths.
 */
export async function claimTerminalStoredPaths(limit = 50): Promise<string[]> {
  const sql = getScheduledSql();
  if (!sql) return [];
  await ensureScheduledTables(sql);
  const rows = (await sql`
    WITH terminal AS (
      SELECT id, video_pathname FROM scheduled_posts
      WHERE video_pathname IS NOT NULL
        AND COALESCE(results->'facebook'->>'manual', '') <> 'pending'
        AND (status = 'posted' OR (status = 'failed' AND attempts >= 5))
      ORDER BY updated_at ASC LIMIT ${limit}
      FOR UPDATE SKIP LOCKED
    ), cleared AS (
      UPDATE scheduled_posts p SET video_pathname = NULL, updated_at = now()
      FROM terminal t WHERE p.id = t.id
      RETURNING t.video_pathname
    )
    SELECT video_pathname FROM cleared`) as Array<{
    video_pathname: string | null;
  }>;
  return rows.map((r) => r.video_pathname).filter((v): v is string => Boolean(v));
}

/** DB throttle for automatic storage cleanup: true at most once per `hours`. */
export async function tryAcquireStorageCleanupSlot(hours = 6): Promise<boolean> {
  const sql = getScheduledSql();
  if (!sql) return false;
  await ensureScheduledTables(sql);
  const rows = (await sql`
    INSERT INTO scheduler_state (id, last_run_at, last_result)
    VALUES (2, now(), 'storage-cleanup-running')
    ON CONFLICT (id) DO UPDATE SET last_run_at = now(), last_result = 'storage-cleanup-running'
    WHERE scheduler_state.last_run_at IS NULL
       OR scheduler_state.last_run_at < now() - make_interval(hours => ${hours})
    RETURNING id`) as unknown[];
  return rows.length > 0;
}

export async function recordStorageCleanup(result: string): Promise<void> {
  const sql = getScheduledSql();
  if (!sql) return;
  await ensureScheduledTables(sql).catch(() => undefined);
  await sql`
    INSERT INTO scheduler_state (id, last_run_at, last_result)
    VALUES (2, now(), ${result.slice(0, 500)})
    ON CONFLICT (id) DO UPDATE SET last_result = EXCLUDED.last_result`
    .catch(() => undefined);
}

export async function getLastStorageCleanup(): Promise<{ at: string; result: string } | null> {
  const sql = getScheduledSql();
  if (!sql) return null;
  await ensureScheduledTables(sql).catch(() => undefined);
  const rows = (await sql`
    SELECT last_run_at, last_result FROM scheduler_state WHERE id = 2 LIMIT 1`
    .catch(() => [])) as Array<{ last_run_at: unknown; last_result: string | null }>;
  if (!rows[0]) return null;
  return { at: iso(rows[0].last_run_at), result: String(rows[0].last_result ?? "") };
}

/** Atomically move an API draft to scheduled (publish now = due immediately). */
export async function publishDraftPost(input: {
  memberId: string; id: string; scheduledAt: string;
  platforms: PlatformId[]; facebookDestination: "page" | "profile" | null;
  tiktokOptions?: TikTokPostOptions | null; youtubeOptions?: YouTubePostOptions | null;
  callbackUrl?: string | null;
}): Promise<ScheduledPostRow | null> {
  const sql = getScheduledSql();
  if (!sql) return null;
  await ensureScheduledTables(sql);
  const rows = (await sql`
    UPDATE scheduled_posts SET status = 'scheduled', scheduled_at = ${input.scheduledAt},
      platforms = ${JSON.stringify(input.platforms)}::jsonb,
      facebook_destination = ${input.facebookDestination},
      tiktok_options = ${input.tiktokOptions ? JSON.stringify(input.tiktokOptions) : null}::jsonb,
      youtube_options = ${input.youtubeOptions ? JSON.stringify(input.youtubeOptions) : null}::jsonb,
      api_callback_url = COALESCE(${input.callbackUrl ?? null}, api_callback_url),
      attempts = 0, next_attempt_at = NULL, error = NULL, updated_at = now()
    WHERE id = ${input.id} AND member_id = ${input.memberId} AND status = 'draft'
    RETURNING *`) as Array<Record<string, unknown>>;
  return rows[0] ? mapRow(rows[0]) : null;
}
