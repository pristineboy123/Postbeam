import assert from "node:assert";import {readFileSync} from "node:fs";
import {memberPlanDateLabel,subscriptionIsCancelled} from "../src/lib/subscriptionDates.ts";
const fmt=i=>i.slice(0,10);let n=0;const check=(name,fn)=>{fn();n++;console.log("ok -",name)};
check("labels",()=>{assert.equal(memberPlanDateLabel({planSource:"paid",currentPeriodEnd:"2027-01-30T00:00:00Z"},fmt),"Renews 2027-01-30");assert.equal(memberPlanDateLabel({planSource:"paid",currentPeriodEnd:"2027-01-30T00:00:00Z",cancelAtPeriodEnd:true},fmt),"Ends 2027-01-30");assert.equal(memberPlanDateLabel({planSource:"owner"},fmt),"No expiry");assert.equal(subscriptionIsCancelled({cancelAtPeriodEnd:true}),true)});
check("wiring",()=>{const db=readFileSync(new URL("../src/lib/server/db.ts",import.meta.url),"utf8");const admin=readFileSync(new URL("../src/app/admin/page.tsx",import.meta.url),"utf8");for(const c of["flutterwave_subscription_id","subscription_started_at","current_period_end"])assert.ok(db.includes(c),c);assert.ok(admin.includes("memberPlanDateLabel"))});
console.log(`\n${n}/2 passed`);
