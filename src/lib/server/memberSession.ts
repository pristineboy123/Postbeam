import type { NextRequest } from "next/server";
import { getGoogleAuthConfig, readSession, type PostbeamSession } from "./auth";
import { getMemberForSession, upsertMember, type MemberRow } from "./db";
import { savePlatformConnection } from "./scheduled";
import { getYouTubeConfig, readConnection } from "./youtube";
import { getTikTokConfig, isTikTokConnectionCurrent, readTikTokConnection } from "./tiktok";
import { getMetaConfig, readMetaConnection } from "./meta";
import { getInstagramConfig, readInstagramConnection } from "./instagram";
import { getLinkedInConfig, readLinkedInConnection } from "./linkedin";

export async function requireMember(
  request: NextRequest,
): Promise<{ session: PostbeamSession; member: MemberRow | null; memberId: string } | null> {
  const config = getGoogleAuthConfig(request);
  const session = await readSession(request, config).catch(() => null);
  if (!session) return null;
  await upsertMember(session).catch(() => false);
  const member = await getMemberForSession(session).catch(() => null);
  return { session, member, memberId: member?.id ?? session.sub };
}

/**
 * Copy any cookie-held platform connections into the database (encrypted),
 * so the scheduler can publish while the member is offline. Existing users
 * migrate automatically the next time they schedule or open Accounts.
 */
export async function backfillConnectionsFromCookies(
  request: NextRequest,
  memberId: string,
): Promise<string[]> {
  const saved: string[] = [];
  try {
    const ytConfig = getYouTubeConfig(request);
    if (ytConfig.configured) {
      const conn = await readConnection(request, ytConfig);
      if (conn && (await savePlatformConnection(memberId, "youtube", conn, conn.channel.title))) {
        saved.push("youtube");
      }
    }
  } catch { /* best effort */ }
  try {
    const ttConfig = getTikTokConfig(request);
    if (ttConfig.configured) {
      const conn = await readTikTokConnection(request, ttConfig);
      if (conn && (await isTikTokConnectionCurrent(ttConfig, conn)) &&
          (await savePlatformConnection(memberId, "tiktok", conn, conn.user.displayName))) {
        saved.push("tiktok");
      }
    }
  } catch { /* best effort */ }
  try {
    const metaConfig = getMetaConfig(request);
    if (metaConfig.configured) {
      const conn = await readMetaConnection(request, metaConfig);
      if (conn && (await savePlatformConnection(memberId, "meta", conn, conn.pages[0]?.name ?? conn.user.name))) {
        saved.push("meta");
      }
    }
  } catch { /* best effort */ }
  try {
    const igConfig = getInstagramConfig(request);
    if (igConfig.configured) {
      const conn = await readInstagramConnection(request, igConfig);
      if (conn && (await savePlatformConnection(memberId, "instagram", conn, conn.user.username ? `@${conn.user.username}` : conn.user.name ?? "Instagram"))) {
        saved.push("instagram");
      }
    }
  } catch { /* best effort */ }
  try {
    const liConfig = getLinkedInConfig(request);
    if (liConfig.configured) {
      const conn = await readLinkedInConnection(request, liConfig);
      if (conn && (await savePlatformConnection(memberId, "linkedin", conn, conn.user.name))) {
        saved.push("linkedin");
      }
    }
  } catch { /* best effort */ }
  return saved;
}
