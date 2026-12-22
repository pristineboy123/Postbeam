
export type TicketCategory =
  | "Account"
  | "Billing"
  | "Posting issue"
  | "Platform connection"
  | "Bug"
  | "Other";

export const TICKET_CATEGORIES: TicketCategory[] = [
  "Account",
  "Billing",
  "Posting issue",
  "Platform connection",
  "Bug",
  "Other",
];

export type TicketStatus = "Open" | "Answered" | "Closed";

export interface TicketReply {
  body: string;
  at: string;
  from: "owner" | "member";
}

export interface SupportMessage {
  id: string;
  ticketId: string;
  sender: "member" | "support";
  body: string;
  createdAt: string;
}

export interface SupportTicket {
  id: string;
  memberId?: string;
  memberName?: string;
  category: TicketCategory;
  subject: string;
  message: string;
  email: string;
  status: TicketStatus;
  createdAt: string;
  updatedAt?: string;
  memberUnread?: boolean;
  supportUnread?: boolean;
  messages?: SupportMessage[];
  replies?: TicketReply[];
}

export interface SupportTicketCounts {
  total: number;
  open: number;
  answered: number;
  closed: number;
  unread: number;
}

export function normalizeDbTicket(raw: Record<string, unknown>): SupportTicket {
  const messages = Array.isArray(raw.messages)
    ? (raw.messages as SupportMessage[])
    : [];
  return {
    id: String(raw.id ?? ""),
    memberId: raw.memberId ? String(raw.memberId) : undefined,
    memberName: raw.memberName ? String(raw.memberName) : undefined,
    category: (TICKET_CATEGORIES.includes(raw.category as TicketCategory)
      ? raw.category
      : "Other") as TicketCategory,
    subject: String(raw.subject ?? ""),
    message: messages.find((m) => m.sender === "member")?.body ?? messages[0]?.body ?? "",
    email: String(raw.email ?? ""),
    status: (["Open", "Answered", "Closed"].includes(String(raw.status))
      ? raw.status
      : "Open") as TicketStatus,
    createdAt: String(raw.createdAt ?? new Date().toISOString()),
    updatedAt: raw.updatedAt ? String(raw.updatedAt) : undefined,
    memberUnread: Boolean(raw.memberUnread),
    supportUnread: Boolean(raw.supportUnread),
    messages,
  };
}

export async function fetchSupportTickets(scope?: "all"): Promise<{
  tickets: SupportTicket[];
  counts: SupportTicketCounts | null;
}> {
  const res = await fetch(`/api/support/tickets${scope === "all" ? "?scope=all" : ""}`, {
    cache: "no-store",
  });
  const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) throw new Error(String(data.error ?? "Could not load support tickets."));
  return {
    tickets: Array.isArray(data.tickets)
      ? (data.tickets as Array<Record<string, unknown>>).map(normalizeDbTicket)
      : [],
    counts: (data.counts as SupportTicketCounts | undefined) ?? null,
  };
}

export async function postSupportTicketAction(
  id: string,
  payload: Record<string, unknown>,
): Promise<SupportTicket> {
  const res = await fetch(`/api/support/tickets/${encodeURIComponent(id)}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) throw new Error(String(data.error ?? "Support action failed."));
  return normalizeDbTicket((data.ticket ?? {}) as Record<string, unknown>);
}

export function clearLocalTickets(): void {
  if (typeof window === "undefined") return;
  window.localStorage.removeItem(STORAGE_KEY);
  window.dispatchEvent(new Event(TICKETS_CHANGED_EVENT));
}

const STORAGE_KEY = "postbeam-support-tickets-v1";
export const TICKETS_CHANGED_EVENT = "postbeam-tickets-changed";

export function loadTickets(): SupportTicket[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as SupportTicket[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function saveTickets(tickets: SupportTicket[]): void {
  if (typeof window === "undefined") return;
  window.localStorage.setItem(STORAGE_KEY, JSON.stringify(tickets));
  window.dispatchEvent(new Event(TICKETS_CHANGED_EVENT));
}

function makeTicketId(existing: SupportTicket[]): string {
  let id = "";
  do {
    id = `PB-${Math.floor(1000 + Math.random() * 9000)}`;
  } while (existing.some((t) => t.id === id));
  return id;
}

export function createTicket(input: {
  category: TicketCategory;
  subject: string;
  message: string;
  email: string;
}): SupportTicket {
  const tickets = loadTickets();
  const ticket: SupportTicket = {
    id: makeTicketId(tickets),
    category: input.category,
    subject: input.subject.trim(),
    message: input.message.trim(),
    email: input.email.trim(),
    status: "Open",
    createdAt: new Date().toISOString(),
  };
  saveTickets([ticket, ...tickets]);
  return ticket;
}

export function closeTicket(id: string): void {
  saveTickets(
    loadTickets().map((t) => (t.id === id ? { ...t, status: "Closed" } : t)),
  );
}

export function replyToTicket(id: string, body: string): void {
  const text = body.trim();
  if (!text) return;
  saveTickets(
    loadTickets().map((t) =>
      t.id === id
        ? {
            ...t,
            status: t.status === "Closed" ? t.status : "Answered",
            replies: [
              ...(t.replies ?? []),
              { body: text, at: new Date().toISOString(), from: "owner" as const },
            ],
          }
        : t,
    ),
  );
}

export function reopenTicket(id: string): void {
  saveTickets(
    loadTickets().map((t) => (t.id === id ? { ...t, status: "Open" } : t)),
  );
}
