import { NextRequest, NextResponse } from "next/server";
import { hasActiveFlutterwaveSubscription, requireBillingContext } from "@/lib/server/billing";
import { cancelFlutterwaveSubscription, flutterwaveConfigured, FlutterwaveApiError } from "@/lib/server/flutterwave";
import { recordCancelReasonDb, updateBillingState } from "@/lib/server/db";
export async function POST(request:NextRequest){
 const ctx=await requireBillingContext(request);if(!ctx)return NextResponse.json({error:"Sign in first."},{status:401});
 const body=await request.json().catch(()=>({})) as {reason?:string;detail?:string};
 if(body.reason)await recordCancelReasonDb(ctx.state.memberId,body.reason.slice(0,200),(body.detail??"").slice(0,500)).catch(()=>undefined);
 const {state}=ctx;
 if(hasActiveFlutterwaveSubscription(state)&&state.flutterwaveSubscriptionId){
  if(!flutterwaveConfigured())return NextResponse.json({error:"Flutterwave cancellation is unavailable right now. Contact support and we will cancel it for you."},{status:503});
  try{await cancelFlutterwaveSubscription(state.flutterwaveSubscriptionId)}catch(e){return NextResponse.json({error:e instanceof FlutterwaveApiError?`Flutterwave could not cancel: ${e.message}`:"Cancellation failed. Your plan is unchanged."},{status:502})}
  await updateBillingState(state.memberId,{cancelAtPeriodEnd:true,subscriptionCancelledAt:new Date().toISOString()});
  return NextResponse.json({cancelled:true,immediate:false,provider:"flutterwave",currentPeriodEnd:state.currentPeriodEnd});
 }
 // Legacy paid period / grant / prepaid: no provider call; honour paid time.
 if(state.currentPeriodEnd&&new Date(state.currentPeriodEnd).getTime()>Date.now()&&state.plan!=="free"){
  await updateBillingState(state.memberId,{cancelAtPeriodEnd:true,subscriptionCancelledAt:new Date().toISOString()});
  return NextResponse.json({cancelled:true,immediate:false,currentPeriodEnd:state.currentPeriodEnd});
 }
 await updateBillingState(state.memberId,{plan:"free",period:"monthly",subscriptionStatus:"canceled",cancelAtPeriodEnd:false});
 return NextResponse.json({cancelled:true,immediate:true});
}
