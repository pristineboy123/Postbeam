import { NextRequest, NextResponse } from "next/server";
import { requireBillingContext } from "@/lib/server/billing";
import { ensureProFreeXCredits, getMemberForSession, getXCreditState } from "@/lib/server/db";
import { X_CREDIT_PACKS, X_CREDITS_PER_POST, X_FREE_CREDITS_PER_30_DAYS } from "@/lib/xCredits";
import { currentFlutterwaveEnvironment } from "@/lib/server/flutterwave";

export async function GET(request: NextRequest) {
  const ctx = await requireBillingContext(request);
  if (!ctx) return NextResponse.json({ error: "Sign in first." }, { status: 401 });
  const member = await getMemberForSession(ctx.session).catch(() => null);
  const plan = ctx.isOwner ? "professional" : (member?.plan ?? ctx.state.plan);
  const isPro = plan === "professional";
  if (isPro && !member?.blocked) {
    await ensureProFreeXCredits(ctx.state.memberId).catch(() => false);
  }
  const state = await getXCreditState(ctx.state.memberId).catch(() => ({ balance: 0, freeUntil: null, history: [] }));
  return NextResponse.json({
    ...state, plan, isPro,
    creditsPerPost: X_CREDITS_PER_POST,
    freePer30Days: X_FREE_CREDITS_PER_30_DAYS,
    packs: X_CREDIT_PACKS,
    environment: currentFlutterwaveEnvironment(),
  }, { headers: { "Cache-Control": "no-store" } });
}
