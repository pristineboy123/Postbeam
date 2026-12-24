import { NextRequest, NextResponse } from "next/server";
import { timingSafeEqual } from "@/lib/server/oauthShared";
import {
  addSupportMessage,
  isDatabaseConfigured,
  listAllSupportTickets,
  sanitizeDbError,
} from "@/lib/server/db";

// Private support watch for the owner: Friday checks this endpoint on a
// schedule to alert Pristine about new support tickets and, only after his
// approval in chat, post a drafted reply. Fail closed without the key.
function authorized(request: NextRequest): boolean {
  const secret = process.env.SUPPORT_WATCH_KEY?.trim();
  if (!secret) return false;
  const header = request.headers.get("authorization") ?? "";
  const expected = `Bearer ${secret}`;
  return header.length === expected.length && timingSafeEqual(header, expected);
}

function json(body: unknown, status = 200) {
  return NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });
}

export async function GET(request: NextRequest) {
  if (!authorized(request)) return json({ error: "Unauthorized" }, 401);
  if (!isDatabaseConfigured()) return json({ error: "Support database is not connected yet.", tickets: [] }, 503);
  try {
    const all = await listAllSupportTickets();
    const waiting = all.filter((t) => t.supportUnread || t.status === "Open");
    return json({
      ok: true,
      checkedAt: new Date().toISOString(),
      waitingCount: waiting.length,
      tickets: waiting.map((t) => ({
        id: t.id,
        email: t.email,
        memberName: t.memberName,
        category: t.category,
        subject: t.subject,
        status: t.status,
        supportUnread: t.supportUnread,
        createdAt: t.createdAt,
        updatedAt: t.updatedAt,
        messages: t.messages.map((m) => ({
          sender: m.sender,
          body: m.body,
          createdAt: m.createdAt,
        })),
      })),
    });
  } catch (error) {
    return json({ error: sanitizeDbError(error), tickets: [] }, 500);
  }
}

export async function POST(request: NextRequest) {
  if (!authorized(request)) return json({ error: "Unauthorized" }, 401);
  if (!isDatabaseConfigured()) return json({ error: "Support database is not connected yet." }, 503);
  const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
  if (body.action !== "reply") return json({ error: "Unknown action." }, 400);
  const ticketId = String(body.ticketId ?? "").trim();
  const text = String(body.body ?? "").trim().slice(0, 5000);
  if (!ticketId || !text) return json({ error: "ticketId and body are required." }, 400);
  try {
    const ticket = await addSupportMessage(ticketId, "support", text);
    if (!ticket) return json({ error: "Ticket not found." }, 404);
    return json({ ok: true, ticketId: ticket.id, status: ticket.status });
  } catch (error) {
    return json({ error: sanitizeDbError(error) }, 500);
  }
}
