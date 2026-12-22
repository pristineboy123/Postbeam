import { NextRequest, NextResponse } from "next/server";
import { getGoogleAuthConfig, readSession } from "@/lib/server/auth";
import {
  createSupportTicket,
  getMemberForSession,
  isAdminSession,
  isDatabaseConfigured,
  listAllSupportTickets,
  listSupportTicketsForMember,
  sanitizeDbError,
  upsertMemberDetailed,
  type SupportTicketStatus,
} from "@/lib/server/db";
import { assertSameOrigin } from "@/lib/server/youtube";

const CATEGORIES = ["Account", "Billing", "Posting issue", "Platform connection", "Bug", "Other"];

function json(body: unknown, status = 200) {
  return NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });
}

async function signedInMember(request: NextRequest) {
  const config = getGoogleAuthConfig(request);
  const session = await readSession(request, config);
  if (!session) return { config, session: null, member: null, memberId: "" };
  await upsertMemberDetailed(session);
  const member = await getMemberForSession(session).catch(() => null);
  return { config, session, member, memberId: member?.id ?? session.sub };
}

export async function GET(request: NextRequest) {
  const { config, session, memberId } = await signedInMember(request);
  if (!session) return json({ error: "Sign in to view your support tickets." }, 401);
  if (!isDatabaseConfigured()) return json({ error: "Support database is not connected yet.", tickets: [] }, 503);
  try {
    const scope = request.nextUrl.searchParams.get("scope");
    const admin = await isAdminSession(session, config.ownerEmail).catch(() => false);
    const tickets = scope === "all" && admin
      ? await listAllSupportTickets()
      : await listSupportTicketsForMember(memberId, session.email);
    return json({
      tickets,
      counts: {
        total: tickets.length,
        open: tickets.filter((t) => t.status === "Open").length,
        answered: tickets.filter((t) => t.status === "Answered").length,
        closed: tickets.filter((t) => t.status === "Closed").length,
        unread: tickets.filter((t) => scope === "all" && admin ? t.supportUnread : t.memberUnread).length,
      },
      checkedAt: new Date().toISOString(),
    });
  } catch (error) {
    return json({ error: sanitizeDbError(error), tickets: [] }, 500);
  }
}

export async function POST(request: NextRequest) {
  const { session, member, memberId } = await signedInMember(request);
  if (!session) return json({ error: "Sign in to contact support." }, 401);
  if (member?.blocked) return json({ error: "This account is suspended." }, 403);
  try { assertSameOrigin(request); } catch { return json({ error: "Bad origin" }, 403); }
  if (!isDatabaseConfigured()) return json({ error: "Support database is not connected yet." }, 503);
  const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
  try {
    if (Array.isArray(body.legacyTickets)) {
      const imported = [];
      for (const raw of body.legacyTickets.slice(0, 50)) {
        const t = raw as Record<string, unknown>;
        const subject = String(t.subject ?? "").trim().slice(0, 200);
        const message = String(t.message ?? "").trim().slice(0, 5000);
        if (!subject || !message) continue;
        const status = ["Open", "Answered", "Closed"].includes(String(t.status))
          ? (String(t.status) as SupportTicketStatus) : "Open";
        imported.push(await createSupportTicket({
          memberId,
          email: session.email,
          category: CATEGORIES.includes(String(t.category)) ? String(t.category) : "Other",
          subject,
          message,
          legacyId: String(t.id ?? "").slice(0, 64) || null,
          status,
          createdAt: typeof t.createdAt === "string" ? t.createdAt : null,
          replies: Array.isArray(t.replies)
            ? (t.replies as Array<Record<string, unknown>>).slice(0, 50).map((r) => ({
                body: String(r.body ?? "").slice(0, 5000),
                at: typeof r.at === "string" ? r.at : undefined,
                from: String(r.from ?? "member"),
              }))
            : [],
        }));
      }
      return json({ ok: true, imported: imported.length, tickets: imported });
    }
    const subject = String(body.subject ?? "").trim().slice(0, 200);
    const message = String(body.message ?? "").trim().slice(0, 5000);
    if (!subject) return json({ error: "Please add a subject." }, 400);
    if (!message) return json({ error: "Please describe the issue." }, 400);
    const ticket = await createSupportTicket({
      memberId,
      email: session.email,
      category: CATEGORIES.includes(String(body.category)) ? String(body.category) : "Other",
      subject,
      message,
    });
    return json({ ok: true, ticket }, 201);
  } catch (error) {
    return json({ error: sanitizeDbError(error) }, 500);
  }
}
