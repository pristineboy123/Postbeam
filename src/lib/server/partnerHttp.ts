import { NextResponse } from "next/server";
import type { ScheduledPostRow } from "./scheduled";
import { partnerPostStatus, validCallbackUrl } from "../partnerApiShared";

export { validCallbackUrl };

export function apiError(status: number, code: string, error: string, extra: Record<string, unknown> = {}) {
  return NextResponse.json({ error: { code, message: error, ...extra } }, { status });
}

export function postStatusPayload(row: ScheduledPostRow) {
  return {
    id: row.id,
    status: partnerPostStatus(row),
    title: row.title,
    caption: row.caption,
    platforms: row.platforms,
    scheduledAt: row.scheduledAt,
    publishedAt: row.publishedAt,
    createdAt: row.createdAt,
    attempts: row.attempts,
    error: row.error,
    facebookDestination: row.facebookDestination,
    manualExpiresAt: row.manualExpiresAt,
    results: Object.fromEntries(
      Object.entries(row.results).map(([platform, r]) => [
        platform,
        {
          ok: r.ok,
          url: r.url ?? null,
          error: r.error ?? null,
          note: r.note ?? null,
          manual: r.manual ?? null,
          at: r.at,
        },
      ]),
    ),
  };
}
