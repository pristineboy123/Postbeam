import { NextRequest, NextResponse } from "next/server";
import {
  hasActivePaystackSubscription,
  requireBillingContext,
} from "@/lib/server/billing";
import {
  paystackConfigured,
  paystackManageLink,
  PaystackApiError,
} from "@/lib/server/paystack";

/** Hosted Paystack manage link: update card or cancel (Nigeria subs). */
export async function POST(request: NextRequest) {
  const ctx = await requireBillingContext(request);
  if (!ctx) {
    return NextResponse.json({ error: "Sign in first." }, { status: 401 });
  }
  const { state } = ctx;
  if (!hasActivePaystackSubscription(state) || !state.paystackSubscriptionCode) {
    return NextResponse.json(
      { error: "No Paystack subscription to manage on this account." },
      { status: 400 },
    );
  }
  if (!paystackConfigured()) {
    return NextResponse.json(
      { error: "Paystack is not configured on the server right now." },
      { status: 503 },
    );
  }
  try {
    const link = await paystackManageLink(state.paystackSubscriptionCode);
    if (!link) {
      return NextResponse.json(
        { error: "Paystack did not return a manage link. Please try again." },
        { status: 502 },
      );
    }
    return NextResponse.json({ manageUrl: link, provider: "paystack" });
  } catch (error) {
    if (error instanceof PaystackApiError) {
      return NextResponse.json(
        { error: `Paystack could not open subscription management: ${error.message}` },
        { status: 502 },
      );
    }
    return NextResponse.json(
      { error: "Subscription management could not be opened. Please try again." },
      { status: 500 },
    );
  }
}
