import { NextRequest, NextResponse } from "next/server";
import { getGoogleAuthConfig, isOwnerSession, readSession } from "@/lib/server/auth";
import { assertSameOrigin } from "@/lib/server/oauthShared";
import {
  createPartnerKey, listPartnerKeys, revokePartnerKey, validScopes,
} from "@/lib/server/partnerApi";

export const maxDuration = 60;

/** Owner-only partner API keys. Non-owners get ordinary 404; Admin undisclosed. */
async function owner(request: NextRequest) {
  const config = getGoogleAuthConfig(request);
  const session = await readSession(request, config);
  return isOwnerSession(session, config);
}

export async function GET(request: NextRequest) {
  if (!(await owner(request))) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const partners = await listPartnerKeys().catch(() => []);
  return NextResponse.json({ partners }, { headers: { "Cache-Control": "no-store" } });
}

export async function POST(request: NextRequest) {
  assertSameOrigin(request);
  if (!(await owner(request))) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const body = (await request.json().catch(() => ({}))) as {
    action?: string; id?: string; name?: string; scopes?: unknown;
    redirectUris?: string[]; rateLimitPerMin?: number;
  };
  if (body.action === "revoke" && body.id) {
    const ok = await revokePartnerKey(body.id).catch(() => false);
    return NextResponse.json({ ok });
  }
  const name = body.name?.trim().slice(0, 80) ?? "";
  if (!name) return NextResponse.json({ error: "Give the partner a name, e.g. CutX." }, { status: 400 });
  const redirectUris = (body.redirectUris ?? [])
    .map((u) => String(u).trim()).filter(Boolean).slice(0, 10);
  for (const uri of redirectUris) {
    try {
      const url = new URL(uri);
      if (url.protocol !== "https:" && url.hostname !== "localhost") throw new Error();
    } catch {
      return NextResponse.json({ error: `Redirect URI must be https: ${uri}` }, { status: 400 });
    }
  }
  const rate = Math.min(1000, Math.max(10, Number(body.rateLimitPerMin ?? 120) || 120));
  const { partner, key } = await createPartnerKey({
    name, scopes: validScopes(body.scopes), redirectUris, rateLimitPerMin: rate,
  });
  // Key shown once to the owner; only its hash is stored.
  return NextResponse.json({ partner, key }, { headers: { "Cache-Control": "no-store" } });
}
