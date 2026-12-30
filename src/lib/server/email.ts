import {
  WELCOME_EMAIL_SUBJECT,
  welcomeEmailHtml,
  welcomeEmailText,
} from "../welcomeEmail";
import {
  connectNudgeEmailHtml,
  connectNudgeEmailText,
  connectNudgeSubject,
} from "../connectNudgeEmail";

/**
 * Transactional email via Resend's HTTP API (no SDK dependency).
 * Dormant until RESEND_API_KEY is set in Vercel (Production + Preview)
 * AND the sending domain is verified in Resend (DKIM/SPF DNS records).
 * From defaults to support@postbeamhq.com; override with WELCOME_EMAIL_FROM.
 * Replies go to postbeamhq@gmail.com, which Pristine reads.
 */
export function emailConfigured(): boolean {
  return Boolean(process.env.RESEND_API_KEY?.trim());
}

export function welcomeEmailFrom(): string {
  return (
    process.env.WELCOME_EMAIL_FROM?.trim() ||
    "Pristine from Postbeam <support@postbeamhq.com>"
  );
}

export interface SendResult {
  ok: boolean;
  configured: boolean;
  error: string | null;
}

async function sendViaResend(options: {
  to: string;
  subject: string;
  html: string;
  text: string;
  idempotencyKey: string;
  tag: string;
}): Promise<SendResult> {
  const key = process.env.RESEND_API_KEY?.trim();
  if (!key) return { ok: false, configured: false, error: "RESEND_API_KEY is not set." };
  try {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${key}`,
        "Content-Type": "application/json",
        // Same member can never receive two copies from a retry within
        // Resend's idempotency window, even if our DB write is lost.
        "Idempotency-Key": options.idempotencyKey,
      },
      body: JSON.stringify({
        from: welcomeEmailFrom(),
        to: [options.to],
        reply_to: "postbeamhq@gmail.com",
        subject: options.subject,
        html: options.html,
        text: options.text,
        tags: [{ name: "type", value: options.tag }],
      }),
    });
    if (!res.ok) {
      const detail = (await res.text().catch(() => "")).slice(0, 300);
      return { ok: false, configured: true, error: `Resend ${res.status}: ${detail}` };
    }
    return { ok: true, configured: true, error: null };
  } catch (error) {
    return {
      ok: false,
      configured: true,
      error: error instanceof Error ? error.message : "Email send failed.",
    };
  }
}

export async function sendWelcomeEmail(
  to: string,
  memberId: string,
): Promise<SendResult> {
  return sendViaResend({
    to,
    subject: WELCOME_EMAIL_SUBJECT,
    html: welcomeEmailHtml(),
    text: welcomeEmailText(),
    idempotencyKey: `postbeam-welcome-${memberId}`,
    tag: "welcome",
  });
}

export async function sendConnectNudgeEmail(
  to: string,
  memberId: string,
  name?: string | null,
): Promise<SendResult> {
  return sendViaResend({
    to,
    subject: connectNudgeSubject(name),
    html: connectNudgeEmailHtml(name),
    text: connectNudgeEmailText(name),
    idempotencyKey: `postbeam-connect-nudge-${memberId}`,
    tag: "connect_nudge",
  });
}
