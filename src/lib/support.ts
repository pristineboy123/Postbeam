/**
 * support.ts — support tickets ("I have an issue, help me").
 *
 * For this MVP, tickets are saved in the browser's
 * localStorage, just like posts (store.ts), plan (plan.ts)
 * and profile (profile.ts).
 *
 * HONEST LIMIT: there is no real support inbox yet. Saving a
 * ticket here does NOT email anyone. The next step is to
 * connect an email/helpdesk service (e.g. a support inbox or
 * a tool like Crisp/Intercom/Zendesk); when that happens,
 * only this file changes — the Support page stays the same.
 */

/** The kind of issue — shown as a dropdown on the form. */
export type TicketCategory =
  | "Account"
  | "Billing"
  | "Posting issue"
  | "Platform connection"
  | "Bug"
  | "Other";

/** All categories, in the order the dropdown shows them. */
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
  /** ISO date string. */
  at: string;
  from: "owner" | "member";
}

export interface SupportTicket {
  /** Friendly ticket number, e.g. "PB-4832". */
  id: string;
  category: TicketCategory;
  subject: string;
  message: string;
  /** Email the member typed (prefilled from their profile). */
  email: string;
  status: TicketStatus;
  /** ISO date string of when the ticket was created. */
  createdAt: string;
  /** Replies from the owner (Admin panel) / member. */
  replies?: TicketReply[];
}

const STORAGE_KEY = "postbeam-support-tickets-v1";
/** Event fired when tickets change, so open pages re-render. */
export const TICKETS_CHANGED_EVENT = "postbeam-tickets-changed";

/** Load all tickets, newest first. */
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

/** Save the full ticket list and tell every open page. */
function saveTickets(tickets: SupportTicket[]): void {
  if (typeof window === "undefined") return;
  window.localStorage.setItem(STORAGE_KEY, JSON.stringify(tickets));
  window.dispatchEvent(new Event(TICKETS_CHANGED_EVENT));
}

/** Make a short, friendly ticket number like "PB-4832". */
function makeTicketId(existing: SupportTicket[]): string {
  let id = "";
  do {
    id = `PB-${Math.floor(1000 + Math.random() * 9000)}`;
  } while (existing.some((t) => t.id === id));
  return id;
}

/**
 * Create a new ticket from the support form.
 * Returns the saved ticket so the page can show its number.
 */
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

/** Close a ticket (the member's issue is resolved). */
export function closeTicket(id: string): void {
  saveTickets(
    loadTickets().map((t) => (t.id === id ? { ...t, status: "Closed" } : t)),
  );
}

/** Owner replies to a ticket from the Admin panel. */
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

/** Reopen a closed/answered ticket. */
export function reopenTicket(id: string): void {
  saveTickets(
    loadTickets().map((t) => (t.id === id ? { ...t, status: "Open" } : t)),
  );
}
