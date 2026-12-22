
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

export interface SupportTicket {
  id: string;
  category: TicketCategory;
  subject: string;
  message: string;
  email: string;
  status: TicketStatus;
  createdAt: string;
  replies?: TicketReply[];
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
