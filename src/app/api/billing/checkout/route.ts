import { NextRequest, NextResponse } from "next/server";
import { hasActiveFlutterwaveSubscription, hasActiveSubscription, requireBillingContext } from "@/lib/server/billing";
import { createFlutterwaveCheckout, ensureFlutterwavePlan, flutterwaveConfigured, FlutterwaveApiError, FlutterwaveNotConfiguredError } from "@/lib/server/flutterwave";
import { checkoutCurrencyFor, introAmount, planAmount, PLAN_USD, type BillingPeriodId, type PaidPlanId } from "@/lib/server/flutterwaveShared";
const PAID:PaidPlanId[]=["basic","creator","professional"];
export async function POST(request:NextRequest){
 const ctx=await requireBillingContext(request); if(!ctx)return NextResponse.json({error:"Sign in with Google first, then choose a plan."},{status:401});
 if(ctx.isOwner)return NextResponse.json({error:"Owner account already has every plan unlocked."},{status:400});
 if(!flutterwaveConfigured())return NextResponse.json({error:"Flutterwave payments are not configured yet — nothing was charged."},{status:503});
 const body=await request.json().catch(()=>({})) as {plan?:string;period?:string;currency?:string};
 const plan=PAID.find(p=>p===body.plan); if(!plan)return NextResponse.json({error:"Unknown plan."},{status:400});
 const period:BillingPeriodId=body.period==="yearly"?"yearly":"monthly";
 const currency=checkoutCurrencyFor(body.currency); const {state}=ctx;
 const switching=hasActiveFlutterwaveSubscription(state)?state.flutterwaveSubscriptionId:null;
 if(switching&&state.plan===plan&&state.period===period&&(state.subscriptionCurrency??"USD")===currency)return NextResponse.json({error:"You are already on this plan."},{status:409});
 if(!switching&&hasActiveSubscription(state))return NextResponse.json({error:"Your current paid period is still running. Subscribe again after it ends — this avoids paying twice."},{status:409});
 const prepaidActive=Boolean(state.prepaidPlan&&state.prepaidUntil&&new Date(state.prepaidUntil).getTime()>Date.now());
 if(prepaidActive&&!switching)return NextResponse.json({error:`Your current plan is paid until ${new Date(state.prepaidUntil as string).toLocaleDateString("en-GB",{day:"numeric",month:"long",year:"numeric"})}. Subscribe after it ends.`},{status:409});
 if(state.cancelAtPeriodEnd&&hasActiveSubscription(state)&&!switching)return NextResponse.json({error:"Your subscription is set to cancel at period end. Subscribe again after it ends."},{status:409});
 const periodLabel=period==="yearly"?"year":"month";
 const intro=plan==="basic"&&period==="monthly"&&!state.introUsed&&!switching;
 const amount=intro?introAmount(currency):planAmount(plan,period,currency);
 const txRef=`pb-plan-${state.memberId}-${crypto.randomUUID()}`;
 try{
  const paymentPlan=await ensureFlutterwavePlan(plan,period,currency);
  const checkout=await createFlutterwaveCheckout({amount,currency,email:ctx.session.email,name:ctx.session.name,txRef,redirectUrl:`${ctx.siteUrl}/billing/success`,title:`Postbeam ${PLAN_USD[plan].name}`,description:intro?`First month offer, then ${currency} ${planAmount(plan,period,currency)}/${periodLabel}. Auto-renews; cancel anytime in Billing.`:`${currency} ${amount}/${periodLabel}. Auto-renews; cancel anytime in Billing.`,paymentPlan,meta:{kind:"plan",member_id:state.memberId,plan,period,currency,intro:String(intro),switch_from:switching??""}});
  return NextResponse.json({checkoutUrl:checkout.checkoutUrl,currency,provider:"flutterwave"});
 }catch(e){if(e instanceof FlutterwaveNotConfiguredError)return NextResponse.json({error:"Flutterwave payments are not configured yet — nothing was charged."},{status:503});if(e instanceof FlutterwaveApiError)return NextResponse.json({error:`Flutterwave could not start checkout: ${e.message}`},{status:502});return NextResponse.json({error:"Checkout could not be started. Nothing was charged."},{status:500})}
}
