import { NextRequest, NextResponse } from "next/server";
import { requireBillingContext, retentionEligible } from "@/lib/server/billing";
import {
  BachsApiError,
  bachsConfigured,
  switchBachsSubscriptionProduct,
} from "@/lib/server/bachs";
import { updateBillingState } from "@/lib/server/db";

export async function POST(request: NextRequest) {
  const ctx = await requireBillingContext(request);
  if (!ctx) {
    return NextResponse.json({ error: "Sign in first." }, { status: 401 });
  }
  if (!bachsConfigured()) {
    return NextResponse.json(
      { error: "Payments are not configured yet." },
      { status: 503 },
    );
  }
  const { state } = ctx;
  if (!(await retentionEligible(state)) || !state.bachsSubscriptionId) {
    return NextResponse.json(
      {
        error:
          "The 40% stay offer is only for Starter monthly members who have paid both the $1 first month and the $8 second month.",
      },
      { status: 403 },
    );
  }
  try {
    // Next renewal bills $4.80; after that invoice is paid the webhook
    // switches the subscription back to the regular $8 Starter product.
    await switchBachsSubscriptionProduct(
      state.bachsSubscriptionId,
      "basic-retention-monthly",
      "none",
    );
    await updateBillingState(state.memberId, { retentionState: "applied" });
    return NextResponse.json({ applied: true, nextAmount: 4.8 });
  } catch (error) {
    if (error instanceof BachsApiError) {
      return NextResponse.json(
        { error: `Bachs could not apply the offer: ${error.message}` },
        { status: 502 },
      );
    }
    return NextResponse.json(
      { error: "The offer could not be applied. Your plan is unchanged." },
      { status: 500 },
    );
  }
}
