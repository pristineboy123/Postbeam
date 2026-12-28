// Unit tests for the pure Bachs helpers (signature verification, catalog,
// environment detection). Run: node scripts/test-bachs.mjs
// Uses Node's type stripping to import the TypeScript source directly.
import { createHmac } from "node:crypto";
import assert from "node:assert";
import {
  BACHS_CATALOG,
  bachsBaseUrl,
  bachsEnvironment,
  catalogItem,
  extractAmount,
  normalizeBachsAmountUsd,
  parseCreditPurchaseEvent,
  standardSku,
  subscriptionGrantsAccess,
  verifyBachsSignature,
} from "../src/lib/server/bachsShared.ts";
import { amountToUsd, formatUsdInCurrency } from "../src/lib/currencyRates.ts";
import { creditPurchasePriceUsd } from "../src/lib/xCredits.ts";

let passed = 0;
function check(name, fn) {
  fn();
  passed++;
  console.log(`ok - ${name}`);
}

check("environment from key prefix", () => {
  assert.equal(bachsEnvironment("sk_sandbox_abc"), "sandbox");
  assert.equal(bachsEnvironment("sk_live_abc"), "live");
  assert.equal(bachsEnvironment(""), null);
  assert.equal(bachsEnvironment(undefined), null);
  assert.equal(bachsEnvironment("pk_live_abc"), null);
  assert.equal(bachsBaseUrl("sandbox"), "https://sandbox-api.bachs.io");
  assert.equal(bachsBaseUrl("live"), "https://api.bachs.io");
});

check("catalog prices match Postbeam pricing", () => {
  const bySku = Object.fromEntries(BACHS_CATALOG.map((i) => [i.sku, i]));
  assert.equal(bySku["basic-intro-monthly"].amount, "1.00");
  assert.equal(bySku["basic-retention-monthly"].amount, "4.80");
  assert.equal(bySku["basic-monthly"].amount, "8.00");
  assert.equal(bySku["basic-yearly"].amount, "57.60");
  assert.equal(bySku["creator-monthly"].amount, "21.00");
  assert.equal(bySku["creator-yearly"].amount, "151.20");
  assert.equal(bySku["professional-monthly"].amount, "50.00");
  assert.equal(bySku["professional-yearly"].amount, "360.00");
  assert.equal(standardSku("creator", "yearly"), "creator-yearly");
  assert.equal(catalogItem("nope"), null);
  // Yearly is exactly 40% off 12 monthly payments.
  for (const plan of ["basic", "creator", "professional"]) {
    const monthly = Number(bySku[`${plan}-monthly`].amount);
    const yearly = Number(bySku[`${plan}-yearly`].amount);
    assert.ok(Math.abs(yearly - monthly * 12 * 0.6) < 0.005, plan);
  }
});

check("access follows subscription status", () => {
  assert.equal(subscriptionGrantsAccess("active"), true);
  assert.equal(subscriptionGrantsAccess("trialing"), true);
  assert.equal(subscriptionGrantsAccess("past_due"), true);
  assert.equal(subscriptionGrantsAccess("unpaid"), false);
  assert.equal(subscriptionGrantsAccess("canceled"), false);
  assert.equal(subscriptionGrantsAccess("paused"), false);
});

const secret = "whsec_test_secret";
const rawBody = JSON.stringify({ id: "evt_1", type: "invoice.paid", data: { id: "inv_1" } });
const now = 1_800_000_000;
function sign(ts, body, key = secret) {
  return createHmac("sha256", key).update(`${ts}.${body}`).digest("hex");
}

check("valid V2 signature accepted", () => {
  assert.equal(
    verifyBachsSignature({
      rawBody, secret, nowSeconds: now,
      signatureV2: `t=${now},v1=${sign(now, rawBody)}`,
    }),
    true,
  );
});

check("rotation: any matching v1 accepted", () => {
  assert.equal(
    verifyBachsSignature({
      rawBody, secret, nowSeconds: now,
      signatureV2: `t=${now},v1=${"0".repeat(64)},v1=${sign(now, rawBody)}`,
    }),
    true,
  );
});

check("legacy signature + timestamp headers accepted", () => {
  assert.equal(
    verifyBachsSignature({
      rawBody, secret, nowSeconds: now,
      signature: sign(now, rawBody), timestamp: String(now),
    }),
    true,
  );
});

check("tampered body rejected", () => {
  assert.equal(
    verifyBachsSignature({
      rawBody: rawBody.replace("inv_1", "inv_2"), secret, nowSeconds: now,
      signatureV2: `t=${now},v1=${sign(now, rawBody)}`,
    }),
    false,
  );
});

check("wrong secret rejected", () => {
  assert.equal(
    verifyBachsSignature({
      rawBody, secret: "whsec_other", nowSeconds: now,
      signatureV2: `t=${now},v1=${sign(now, rawBody)}`,
    }),
    false,
  );
});

check("stale timestamp rejected (replay protection)", () => {
  const old = now - 3600;
  assert.equal(
    verifyBachsSignature({
      rawBody, secret, nowSeconds: now,
      signatureV2: `t=${old},v1=${sign(old, rawBody)}`,
    }),
    false,
  );
});

check("missing headers/secret rejected", () => {
  assert.equal(verifyBachsSignature({ rawBody, secret, nowSeconds: now }), false);
  assert.equal(
    verifyBachsSignature({ rawBody, secret: "", nowSeconds: now, signatureV2: `t=${now},v1=${sign(now, rawBody)}` }),
    false,
  );
});

check("amount extraction", () => {
  assert.equal(extractAmount({ amount_paid: "8.00" }), 8);
  assert.equal(extractAmount({ amount: 4.8 }), 4.8);
  assert.equal(extractAmount({ total: "57.60" }), 57.6);
  assert.equal(extractAmount({}), null);
});

check("checkout.completed paid grants credits (real Bachs shape)", () => {
  const r = parseCreditPurchaseEvent("checkout.completed", {
    checkout_id: "chk_1", status: "completed", payment_status: "paid",
    amount: "50.00", currency: "USD", reference: "x-credit-purchase-500-abc",
    metadata: { kind: "x_credits", credits: "500", credit_reference: "x-credit-purchase-500-abc", member_id: "m1", sku: "x-credits-500" },
  });
  assert.equal(r.paid, true); assert.equal(r.isCreditPurchase, true);
  assert.equal(r.credits, 500); assert.equal(r.reference, "x-credit-purchase-500-abc");
  assert.equal(r.memberId, "m1");
});

check("collection.succeeded without checkout metadata still parses", () => {
  const r = parseCreditPurchaseEvent("collection.succeeded", {
    charge_id: "chr_1", checkout_id: "chk_1", status: "SUCCEEDED",
    amount: "50.00", currency: "USD", reference: "x-credit-purchase-500-abc",
    metadata: {}, customer: { id: "cust_1", email: "a@example.com" },
  });
  assert.equal(r.paid, true); assert.equal(r.credits, 500);
  assert.equal(r.reference, "x-credit-purchase-500-abc");
});

check("free/unpaid checkout never grants", () => {
  const r = parseCreditPurchaseEvent("checkout.completed", {
    status: "completed", payment_status: "no_payment_required", amount: "0",
    metadata: { kind: "x_credits", credits: "500" },
  });
  assert.equal(r.paid, false);
});

check("subscription checkout is not a credit purchase", () => {
  const r = parseCreditPurchaseEvent("checkout.completed", {
    status: "completed", payment_status: "paid", amount: "50.00",
    metadata: { plan: "professional", sku: "professional-monthly" },
  });
  assert.equal(r.isCreditPurchase, false);
});

check("credit activity converts accurately per selected currency", () => {
  // Canonical pack USD prices: 100/$10, 200/$20, 500/$50.
  assert.equal(formatUsdInCurrency(10, "EUR", true), "€9.20");
  assert.equal(formatUsdInCurrency(20, "EUR", true), "€18.40");
  assert.equal(formatUsdInCurrency(50, "EUR", true), "€46.00");
  assert.equal(formatUsdInCurrency(10, "NGN", true), "₦15,500");
  assert.equal(formatUsdInCurrency(20, "NGN", true), "₦31,000");
  assert.equal(formatUsdInCurrency(50, "NGN", true), "₦77,500");
  assert.equal(formatUsdInCurrency(20, "USD", true), "$20.00");
});

check("local-currency settlement amount never stored/shown as USD", () => {
  // Screenshot bug: 200-credit pack stored 30447.50 (naira settlement),
  // displayed as €28,011.70. Canonical pack price must win.
  assert.equal(creditPurchasePriceUsd(200, 30447.5), 20);
  assert.equal(creditPurchasePriceUsd(100, 10), 10);
  assert.equal(creditPurchasePriceUsd(500, 50), 50);
  assert.equal(normalizeBachsAmountUsd({ amount: 30447.5, currency: "NGN", kind: "x_credits", reference: "x-credits-x-credit-purchase-200-abc" }), 20);
  assert.equal(normalizeBachsAmountUsd({ amount: 30447.5, currency: "USD", kind: "x_credits", credits: 200 }), 20);
  assert.equal(amountToUsd(31000, "NGN"), 20);
  assert.equal(normalizeBachsAmountUsd({ amount: 12400, currency: "NGN", kind: "invoice" }), 8);
  assert.equal(normalizeBachsAmountUsd({ amount: 8, currency: "USD", kind: "invoice" }), 8);
});

console.log(`\n${passed} Bachs helper tests passed.`);
