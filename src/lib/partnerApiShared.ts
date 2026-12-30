import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";

export const PARTNER_SCOPES = [
  "accounts:read",
  "uploads:write",
  "drafts:write",
  "posts:publish",
  "posts:read",
] as const;
export type PartnerScope = (typeof PARTNER_SCOPES)[number];

export function hashSecret(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}
export function newSecret(prefix: string): string {
  return `${prefix}_${randomBytes(32).toString("base64url")}`;
}
export function validScopes(value: unknown): PartnerScope[] {
  if (!Array.isArray(value)) return [...PARTNER_SCOPES];
  const scopes = value.filter((s): s is PartnerScope =>
    (PARTNER_SCOPES as readonly string[]).includes(String(s)),
  );
  return scopes.length ? [...new Set(scopes)] : [...PARTNER_SCOPES];
}
export function scopeAllowed(granted: string[], needed: PartnerScope): boolean {
  return granted.includes(needed);
}
export function verifyWebhookSignature(secret: string, body: string, signature: string): boolean {
  const expected = createHmac("sha256", secret).update(body).digest("hex");
  const a = Buffer.from(expected);
  const b = Buffer.from(signature.replace(/^sha256=/, ""));
  return a.length === b.length && timingSafeEqual(a, b);
}

export interface PartnerPostRowLike {
  id: string; title: string; caption: string; platforms: string[];
  status: string; scheduledAt: string; publishedAt: string | null;
  createdAt: string; attempts: number; error: string | null;
  facebookDestination: string | null; manualExpiresAt: string | null;
  results: Record<string, { ok: boolean; url?: string; error?: string; note?: string; manual?: string; at: string }>;
}

export function partnerPostStatus(row: PartnerPostRowLike): string {
  const entries = Object.values(row.results ?? {});
  if (row.status === "draft") return "draft";
  if (entries.some((r) => r.manual === "pending")) return "ready_to_share";
  if (entries.some((r) => r.ok)) {
    return entries.some((r) => !r.ok && !r.manual) ? "partially_posted" : "posted";
  }
  return row.status;
}

export function validCallbackUrl(value: unknown): string | null {
  if (typeof value !== "string" || !value) return null;
  try {
    const url = new URL(value);
    return url.protocol === "https:" ? url.toString() : null;
  } catch {
    return null;
  }
}
