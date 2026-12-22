import { NextRequest, NextResponse } from "next/server";
import { getGoogleAuthConfig, readSession } from "@/lib/server/auth";
import {
  addSupportMessage,
  getMemberForSession,
  getSupportTicket,
  isAdminSession,
  isDatabaseConfigured,
  markSupportTicketRead,
  sanitizeDbError,
  setSupportTicketStatus,
  upsertMemberDetailed,
} from "@/lib/server/db";
import { assertSameOrigin } from "@/lib/server/youtube";

function json(body: unknown, status = 200) {
  return NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });
}

async function authorize(request: NextRequest, ticketId: string) {
  const config = getGoogleAuthConfig(request);
  const session = await readSession(request, config);
  if (!session) return { error: json({ error: "Sign in first." }, 401) };
  if (!isDatabaseConfigured()) return { error: json({ error: "Support database is not connected yet." }, 503) };
  await upsertMemberDetailed(session);
  const member = await getMemberForSession(session).catch(() => null);
  const memberId = member?.id ?? session.sub;
  const admin = await isAdminSession(session, config.ownerEmail).catch(() => false);
  const ticket = await getSupportTicket(ticketId);
  if (!ticket) return { error: json({ error: "Ticket not found." }, 404) };
  const own = ticket.memberId === memberId || ticket.email.toLowerCase() === session.email.toLowerCase();
  if (!admin && !own) return { error: json({ error: "Ticket not found." }, 404) };
  return { config, session, member, memberId, admin, own, ticket };
}

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  try {
    const auth = await authorize(request, id);
    if ("error" in auth) return auth.error;
    await markSupportTicketRead(id, auth.admin ? "support" : "member");
    const ticket = await getSupportTicket(id);
    return json({ ticket, viewerIsAdmin: auth.admin });
  } catch (error) {
    return json({ error: sanitizeDbError(error) }, 500);
  }
}

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  try {
    const auth = await authorize(request, id);
    if ("error" in auth) return auth.error;
    try { assertSameOrigin(request); } catch { return json({ error: "Bad origin" }, 403); }
    if (auth.member?.blocked && !auth.admin) return json({ error: "This account is suspended." }, 403);
    const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
    const action = String(body.action ?? "reply");
    if (action === "close" || action === "reopen") {
      const ticket = await setSupportTicketStatus(id, action === "close" ? "Closed" : "Open");
      return json({ ok: true, ticket });
    }
    if (action === "read") {
      await markSupportTicketRead(id, auth.admin ? "support" : "member");
      return json({ ok: true, ticket: await getSupportTicket(id) });
    }
    const message = String(body.body ?? body.message ?? "").trim().slice(0, 5000);
    if (!message) return json({ error: "Write a reply first." }, 400);
    const sender = auth.admin ? "support" : "member";
    const ticket = await addSupportMessage(id, sender, message);
    return json({ ok: true, ticket });
  } catch (error) {
    return json({ error: sanitizeDbError(error) }, 500);
  }
}
