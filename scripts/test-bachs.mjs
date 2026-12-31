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
  isRegionalCurrency,
  ngnSku,
  paymentMethodTypesFor,
  REGIONAL_CURRENCIES,
  parseCreditPurchaseEvent,
  parsePrepaidPlanEvent,
  standardSku,
  subscriptionGrantsAccess,
  verifyBachsSignature,
} from "../src/lib/server/bachsShared.ts";
import { amountToUsd, checkoutCurrencyFor, CURRENCIES, formatUsdInCurrency } from "../src/lib/currencyRates.ts";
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

check("Nigeria NGN plan passes are one-time at exact displayed naira prices", () => {
  const bySku = Object.fromEntries(BACHS_CATALOG.map((i) => [i.sku, i]));
  assert.equal(bySku["basic-intro-monthly-ngn"].amount, "1600.00");
  assert.equal(bySku["basic-monthly-ngn"].amount, "12400.00");
  assert.equal(bySku["basic-yearly-ngn"].amount, "89300.00");
  assert.equal(bySku["creator-monthly-ngn"].amount, "32600.00");
  assert.equal(bySku["creator-yearly-ngn"].amount, "234400.00");
  assert.equal(bySku["professional-monthly-ngn"].amount, "77500.00");
  assert.equal(bySku["professional-yearly-ngn"].amount, "558000.00");
  assert.equal(bySku["x-credits-100-ngn"].amount, "15500.00");
  for (const item of BACHS_CATALOG.filter((i) => i.currency === "NGN")) {
    assert.equal(item.interval, "one_time", item.sku); // NGN cannot recur on Bachs
    // Charged naira equals the pricing-card display of the USD price.
    assert.equal(formatUsdInCurrency(Number(item.usdAmount), "NGN"), `₦${Number(item.amount).toLocaleString("en-US")}`, item.sku);
  }
  assert.equal(bySku["basic-monthly-ngn"].accessDays, 30);
  assert.equal(bySku["basic-yearly-ngn"].accessDays, 365);
  assert.equal(ngnSku("creator-monthly"), "creator-monthly-ngn");
  assert.equal(bySku["basic-retention-monthly-ngn"], undefined);
});

check("NGN plan pass event parses from metadata and from reference alone", () => {
  const ref = "ngn-plan-member-123-basic-monthly-123e4567-e89b-12d3-a456-426614174000";
  const a = parsePrepaidPlanEvent("checkout.completed", {
    status: "completed", payment_status: "paid", reference: ref,
    metadata: { kind: "prepaid_plan", sku: "basic-intro-monthly-ngn", member_id: "member-123", plan: "basic", period: "monthly" },
  });
  assert.equal(a.paid, true); assert.equal(a.plan, "basic");
  assert.equal(a.intro, true); assert.equal(a.amountUsd, 1); assert.equal(a.reference, ref);
  // collection.succeeded may carry no checkout metadata.
  const b = parsePrepaidPlanEvent("collection.succeeded", { status: "SUCCEEDED", reference: ref, amount: "1600.00", currency: "NGN" });
  assert.equal(b.isPrepaidPlan, true); assert.equal(b.plan, "basic");
  assert.equal(b.memberId, "member-123"); assert.equal(b.accessDays, 30);
  const c = parsePrepaidPlanEvent("checkout.completed", {
    status: "completed", payment_status: "paid",
    metadata: { plan: "creator", sku: "creator-monthly" },
  });
  assert.equal(c.isPrepaidPlan, false);
});

check("every Bachs regional currency has products at exact displayed prices", () => {
  const codes = Object.keys(REGIONAL_CURRENCIES);
  assert.deepEqual(codes.sort(), ["AUD","CAD","EUR","GBP","GHS","KES","MWK","NGN","RWF","TZS","UGX","XAF","XOF","ZMW"]);
  for (const code of codes) {
    assert.equal(isRegionalCurrency(code), true, code);
    assert.equal(checkoutCurrencyFor(code), code, code);
    for (const base of ["basic-intro-monthly","basic-monthly","basic-yearly","creator-monthly","creator-yearly","professional-monthly","professional-yearly","x-credits-100","x-credits-200","x-credits-500"]) {
      const item = catalogItem(`${base}-${code.toLowerCase()}`);
      assert.ok(item, `${base}-${code}`);
      assert.equal(item.currency, code);
      assert.equal(item.interval, "one_time");
      const displayed = formatUsdInCurrency(Number(item.usdAmount), code);
      const symbol = CURRENCIES.find((c) => c.code === code).symbol;
      assert.equal(displayed, `${symbol}${Number(item.amount).toLocaleString("en-US", { minimumFractionDigits: Number.isInteger(Number(item.amount)) ? 0 : 2 })}`, item.sku);
    }
  }
  assert.deepEqual(paymentMethodTypesFor("NGN"), ["NGN_CARD","NGN_BANK_TRANSFER","NGN_OPAY"]);
  assert.deepEqual(paymentMethodTypesFor("GHS"), ["MOMO_GHS"]);
  assert.deepEqual(paymentMethodTypesFor("EUR"), ["USD_CARD"]);
  // Bachs does not collect ZAR/INR: clear USD fallback.
  assert.equal(isRegionalCurrency("ZAR"), false);
  assert.equal(checkoutCurrencyFor("ZAR"), "USD");
  assert.equal(checkoutCurrencyFor("INR"), "USD");
  const ref = "regional-plan-member-9-creator-yearly-EUR-123e4567-e89b-12d3-a456-426614174000";
  const ev = parsePrepaidPlanEvent("collection.succeeded", { status: "SUCCEEDED", reference: ref });
  assert.equal(ev.plan, "creator"); assert.equal(ev.period, "yearly"); assert.equal(ev.accessDays, 365);
});

console.log(`\n${passed} Bachs helper tests passed.`);
