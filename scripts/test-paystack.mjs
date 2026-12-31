// Unit tests for the pure Paystack helpers. Run: node scripts/test-paystack.mjs
import { createHmac } from "node:crypto";
import assert from "node:assert";
import { readFileSync } from "node:fs";
import {
  PAYSTACK_PLANS,
  PAYSTACK_INTRO,
  addBillingPeriod,
  chooseNigeriaProvider,
  mapPaystackStatus,
  parsePaystackCharge,
  parsePaystackSubscription,
  paystackEnvironment,
  paystackPlan,
  paystackPlanByAmountInterval,
  paystackStatusGrantsAccess,
  verifyPaystackSignature,
} from "../src/lib/server/paystackShared.ts";
import { formatUsdInCurrency } from "../src/lib/currencyRates.ts";

let passed = 0;
function check(name, fn) {
  fn();
  passed++;
  console.log(`ok - ${name}`);
}

check("environment from key prefix", () => {
  assert.equal(paystackEnvironment("sk_test_abc"), "test");
  assert.equal(paystackEnvironment("sk_live_abc"), "live");
  assert.equal(paystackEnvironment(""), null);
  assert.equal(paystackEnvironment("pk_test_abc"), null);
  assert.equal(paystackEnvironment(undefined), null);
});

check("Nigeria prices exact, kobo correct, display matches", () => {
  const expected = {
    "basic-monthly": [12400, 8],
    "basic-yearly": [89300, 57.6],
    "creator-monthly": [32600, 21],
    "creator-yearly": [234400, 151.2],
    "professional-monthly": [77500, 50],
    "professional-yearly": [558000, 360],
  };
  assert.equal(PAYSTACK_PLANS.length, 6);
  for (const item of PAYSTACK_PLANS) {
    const [ngn, usd] = expected[`${item.plan}-${item.period}`];
    assert.equal(item.amountNgn, ngn, item.sku);
    assert.equal(item.amountKobo, ngn * 100, item.sku);
    assert.equal(item.usdAmount, usd, item.sku);
    assert.equal(item.interval, item.period === "yearly" ? "annually" : "monthly");
    // Pricing-card display (USD x 1550 rounded to 100) equals charge.
    assert.equal(formatUsdInCurrency(usd, "NGN"), `₦${ngn.toLocaleString("en-NG")}`, item.sku);
  }
  assert.equal(PAYSTACK_INTRO.amountNgn, 1600);
  assert.equal(PAYSTACK_INTRO.amountKobo, 160000);
  assert.equal(formatUsdInCurrency(1, "NGN"), "₦1,600");
  assert.equal(paystackPlan("basic", "monthly").amountNgn, 12400);
});

check("Nigeria routing: Paystack only, unavailable without keys", () => {
  assert.equal(chooseNigeriaProvider({ currency: "NGN", paystackConfigured: true }), "paystack");
  assert.equal(chooseNigeriaProvider({ currency: "NGN", requested: "bachs", paystackConfigured: true }), "paystack");
  assert.equal(chooseNigeriaProvider({ currency: "NGN", requested: "paystack", paystackConfigured: false }), "unavailable");
  assert.equal(chooseNigeriaProvider({ currency: "NGN", paystackConfigured: false }), "unavailable");
  assert.equal(chooseNigeriaProvider({ currency: "GBP", paystackConfigured: true }), null);
  assert.equal(chooseNigeriaProvider({ currency: "USD", paystackConfigured: true }), null);
});

check("status mapping and access", () => {
  assert.equal(mapPaystackStatus("active"), "active");
  assert.equal(mapPaystackStatus("non-renewing"), "active");
  assert.equal(mapPaystackStatus("attention"), "past_due");
  assert.equal(mapPaystackStatus("cancelled"), "canceled");
  assert.equal(mapPaystackStatus("completed"), "canceled");
  assert.ok(paystackStatusGrantsAccess("active"));
  assert.ok(paystackStatusGrantsAccess("non-renewing"));
  assert.ok(paystackStatusGrantsAccess("attention"));
  assert.ok(!paystackStatusGrantsAccess("cancelled"));
});

check("billing period addition clamps month end", () => {
  assert.equal(addBillingPeriod(new Date("2026-01-31T10:00:00Z"), "monthly").toISOString(), "2026-02-28T10:00:00.000Z");
  assert.equal(addBillingPeriod(new Date("2026-12-31T10:00:00Z"), "monthly").toISOString(), "2027-01-31T10:00:00.000Z");
  assert.equal(addBillingPeriod(new Date("2026-12-31T10:00:00Z"), "yearly").toISOString(), "2027-12-31T10:00:00.000Z");
});

check("legacy webhook signature HMAC-SHA512", () => {
  const rawBody = JSON.stringify({ event: "charge.success", data: { reference: "r1" } });
  const secret = "sk_test_example";
  const sig = createHmac("sha512", secret).update(rawBody).digest("hex");
  assert.ok(verifyPaystackSignature({ rawBody, legacySignature: sig, secretKey: secret }));
  assert.ok(!verifyPaystackSignature({ rawBody, legacySignature: sig, secretKey: "sk_test_wrong" }));
  assert.ok(!verifyPaystackSignature({ rawBody: rawBody + " ", legacySignature: sig, secretKey: secret }));
  assert.ok(!verifyPaystackSignature({ rawBody, secretKey: secret }));
});

check("new webhook signature whsec t.rawBody with tolerance", () => {
  const rawBody = JSON.stringify({ event: "subscription.create", data: {} });
  const whsec = "whsec_example";
  const t = 1760000000;
  const sig = createHmac("sha512", whsec).update(`${t}.${rawBody}`).digest("hex");
  const header = `t=${t},v1=whk_abc:${sig}`;
  assert.ok(verifyPaystackSignature({
    rawBody, signatureHeader: header, secretKey: "sk_test_x",
    webhookSecret: whsec, nowSeconds: t + 60,
  }));
  assert.ok(!verifyPaystackSignature({
    rawBody, signatureHeader: header, secretKey: "sk_test_x",
    webhookSecret: whsec, nowSeconds: t + 3600,
  }));
  assert.ok(!verifyPaystackSignature({
    rawBody, signatureHeader: header, secretKey: "sk_test_x",
    webhookSecret: "whsec_wrong", nowSeconds: t,
  }));
});

check("charge parsing: intro, plan, renewal", () => {
  const intro = parsePaystackCharge({
    status: "success", reference: "paystack-intro-m1", amount: 160000, currency: "NGN",
    metadata: JSON.stringify({ kind: "paystack_intro", member_id: "m1", plan: "basic", period: "monthly", sku: "paystack-basic-monthly" }),
    customer: { customer_code: "CUS_1", email: "A@Example.com" },
    authorization: { authorization_code: "AUTH_1", reusable: true },
    paid_at: "2026-12-31T10:00:00.000Z",
  });
  assert.equal(intro.paid, true);
  assert.equal(intro.intro, true);
  assert.equal(intro.plan, "basic");
  assert.equal(intro.memberId, "m1");
  assert.equal(intro.customerEmail, "a@example.com");
  assert.equal(intro.authorizationReusable, true);

  const renewal = parsePaystackCharge({
    status: "success", reference: "renewal-1", amount: 3260000, currency: "NGN",
    customer: { customer_code: "CUS_2", email: "b@example.com" },
  });
  assert.equal(renewal.kind, null);
  assert.equal(paystackPlanByAmountInterval(renewal.amountKobo, null)?.plan, "creator");
  assert.equal(paystackPlanByAmountInterval(8930000, "annually")?.plan, "basic");
  assert.equal(paystackPlanByAmountInterval(123, null), null);
});

check("subscription parsing", () => {
  const sub = parsePaystackSubscription({
    subscription_code: "SUB_1", email_token: "tok", status: "non-renewing",
    amount: 1240000, next_payment_date: "2027-01-31T00:00:00.000Z",
    customer: { customer_code: "CUS_1", email: "a@example.com" },
    plan: { plan_code: "PLN_1", interval: "monthly", amount: 1240000 },
  });
  assert.equal(sub.subscriptionCode, "SUB_1");
  assert.equal(sub.emailToken, "tok");
  assert.equal(paystackPlanByAmountInterval(sub.planAmountKobo, sub.planInterval)?.sku, "paystack-basic-monthly");
});

check("wiring: checkout default, webhook, cancel, manage, env", () => {
  const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");
  const checkout = read("src/app/api/billing/checkout/route.ts");
  assert.ok(checkout.includes("chooseNigeriaProvider"));
  assert.ok(checkout.includes("createPaystackCheckout"));
  const webhook = read("src/app/api/paystack/webhook/route.ts");
  for (const ev of ["charge.success", "subscription.create", "subscription.not_renew", "subscription.disable", "invoice.payment_failed"]) {
    assert.ok(webhook.includes(ev), ev);
  }
  assert.ok(webhook.includes("verifyPaystackSignature"));
  assert.ok(webhook.includes("createPaystackSubscription"));
  const cancel = read("src/app/api/billing/cancel/route.ts");
  assert.ok(cancel.includes("disablePaystackSubscription"));
  const manage = read("src/app/api/billing/manage/route.ts");
  assert.ok(manage.includes("paystackManageLink"));
  const env = read(".env.example");
  for (const name of ["PAYSTACK_SECRET_KEY=", "PAYSTACK_PUBLIC_KEY=", "PAYSTACK_WEBHOOK_SECRET="]) {
    assert.ok(env.includes(name), name);
  }
  assert.ok(env.includes("https://www.postbeamhq.com/api/paystack/webhook"));
  const billing = read("src/app/(app)/billing/page.tsx");
  assert.ok(billing.includes("Paystack"));
  assert.ok(!billing.includes("Bachs — one-time"));
  assert.ok(!billing.includes("Auto-renews — cancel anytime"));
  assert.ok(billing.includes("Paystack checkout unavailable"));
  const changelog = read("src/lib/changelog.ts");
  assert.ok(changelog.includes("Nigeria auto-renew with Paystack"));
});

console.log(`\n${passed} Paystack tests passed`);
