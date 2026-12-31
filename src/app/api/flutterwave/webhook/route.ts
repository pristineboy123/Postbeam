import { NextRequest, NextResponse } from "next/server";
import { addPurchasedXCredits, billingEventProcessed, ensureProFreeXCredits, findBillingMember, markBillingEventProcessed, recordBillingPayment, updateBillingState } from "@/lib/server/db";
import { cancelFlutterwaveSubscription, currentFlutterwaveEnvironment, findFlutterwaveSubscription, verifyFlutterwaveTransaction } from "@/lib/server/flutterwave";
import { addBillingPeriod, matchPlanByAmount, normalizeAmountUsd, planAmount, PLAN_USD, verifyFlutterwaveHash, type BillingPeriodId, type PaidPlanId } from "@/lib/server/flutterwaveShared";
export async function POST(request:NextRequest){
 if(!verifyFlutterwaveHash(request.headers.get("verif-hash"),process.env.FLW_SECRET_HASH))return NextResponse.json({error:"bad signature"},{status:401});
 const body=await request.json().catch(()=>null) as any; if(!body)return NextResponse.json({ok:true});
 const event=String(body.event??""); const data=body.data??{};
 try{
  if(event==="subscription.cancelled"){
   const subId=data.id?String(data.id):null; const email=String(data.customer?.customer_email??data.customer?.email??data.email??"").toLowerCase()||null;
   const member=await findBillingMember({subscriptionId:subId,email});
   if(member&&(!subId||member.flutterwaveSubscriptionId===subId)){
     const end=member.currentPeriodEnd?new Date(member.currentPeriodEnd).getTime():0;
     if(end>Date.now())await updateBillingState(member.memberId,{cancelAtPeriodEnd:true,subscriptionCancelledAt:new Date().toISOString()});
     else await updateBillingState(member.memberId,{plan:"free",subscriptionStatus:"canceled",cancelAtPeriodEnd:false,flutterwaveSubscriptionId:null,subscriptionCancelledAt:new Date().toISOString()});
   }
   return NextResponse.json({ok:true});
  }
  if(event!=="charge.completed")return NextResponse.json({ok:true});
  const txId=data.id; if(!txId)return NextResponse.json({ok:true});
  const eventId=`flutterwave-${txId}-${String(data.status??"")}`;
  if(await billingEventProcessed(eventId))return NextResponse.json({ok:true,duplicate:true});
  const tx=await verifyFlutterwaveTransaction(txId);
  const status=String(tx.status??"").toLowerCase(); const currency=String(tx.currency??"USD").toUpperCase();
  const amount=Number(tx.amount??0); const email=String(tx.customer?.email??"").toLowerCase();
  const meta=(tx.meta??{}) as Record<string,any>;
  const member=await findBillingMember({memberId:meta.member_id?String(meta.member_id):null,email:email||null});
  if(status!=="successful"){
    if(member&&member.flutterwaveSubscriptionId)await updateBillingState(member.memberId,{subscriptionStatus:"past_due"});
    await markBillingEventProcessed(eventId,event); return NextResponse.json({ok:true});
  }
  if(!member){await markBillingEventProcessed(eventId,event);return NextResponse.json({ok:true,unmatched:true})}
  const env=currentFlutterwaveEnvironment()??"test";
  if(meta.kind==="x_credits"){
    const credits=Number(meta.credits??0); const ref=String(meta.credit_reference??tx.tx_ref??`flutterwave-${txId}`);
    if([100,200,500].includes(credits)){
      await addPurchasedXCredits(member.memberId,credits,ref,credits/10);
      await recordBillingPayment({id:`x-credits-${ref}`,memberId:member.memberId,subscriptionId:null,environment:env==="live"?"live":"sandbox",kind:"x_credits",status:"paid",amount:credits/10,currency:"USD",plan:"professional",period:null});
    }
    await markBillingEventProcessed(eventId,event); return NextResponse.json({ok:true});
  }
  let plan=(["basic","creator","professional"].includes(String(meta.plan))?meta.plan:null) as PaidPlanId|null;
  let period:BillingPeriodId=meta.period==="yearly"?"yearly":"monthly"; let intro=String(meta.intro)==="true";
  if(!plan){const m=matchPlanByAmount(amount,currency); if(m){plan=m.plan;period=m.period;intro=m.intro}}
  if(!plan){await markBillingEventProcessed(eventId,event);return NextResponse.json({ok:true,unmatched:true})}
  const expected=intro?amount:planAmount(plan,period,currency);
  if(Math.abs(amount-expected)>.01){console.warn("[postbeam] flutterwave amount mismatch");await markBillingEventProcessed(eventId,event);return NextResponse.json({ok:true,unmatched:true})}
  const paidAt=tx.created_at?new Date(tx.created_at):new Date();
  const periodEnd=addBillingPeriod(paidAt,period);
  const sub=await findFlutterwaveSubscription(txId);
  const subId=sub?.id?String(sub.id):member.flutterwaveSubscriptionId;
  await recordBillingPayment({id:`flutterwave-${txId}`,memberId:member.memberId,subscriptionId:subId,environment:env==="live"?"live":"sandbox",kind:"invoice",status:"paid",amount:normalizeAmountUsd(amount,currency),currency:"USD",plan,period,paidAt:paidAt.toISOString()});
  await updateBillingState(member.memberId,{plan,period,billingProvider:"flutterwave",subscriptionCurrency:currency,flutterwaveCustomerId:tx.customer?.id?String(tx.customer.id):undefined,flutterwaveSubscriptionId:subId??undefined,flutterwavePlanId:sub?.plan?String(sub.plan):undefined,subscriptionStatus:"active",subscriptionAmount:PLAN_USD[plan][period],subscriptionStartedAt:member.subscriptionStartedAt??paidAt.toISOString(),currentPeriodStart:paidAt.toISOString(),currentPeriodEnd:periodEnd.toISOString(),cancelAtPeriodEnd:false,introUsed:intro});
  if(plan==="professional")await ensureProFreeXCredits(member.memberId).catch(()=>false);
  const switchFrom=meta.switch_from?String(meta.switch_from):"";
  if(switchFrom&&switchFrom!==subId)await cancelFlutterwaveSubscription(switchFrom).catch(()=>undefined);
  await markBillingEventProcessed(eventId,event);
  return NextResponse.json({ok:true});
 }catch(e){console.error("[postbeam] flutterwave webhook failed",e instanceof Error?e.message:"unknown");return NextResponse.json({error:"retry"},{status:500})}
}
