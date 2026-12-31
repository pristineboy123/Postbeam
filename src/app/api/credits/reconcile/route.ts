import { NextRequest, NextResponse } from "next/server";
import { requireBillingContext } from "@/lib/server/billing";
import { currentFlutterwaveEnvironment, verifyFlutterwaveByReference, FlutterwaveApiError } from "@/lib/server/flutterwave";
import { addPurchasedXCredits, getXCreditState, recordBillingPayment } from "@/lib/server/db";
export async function POST(request:NextRequest){
 const ctx=await requireBillingContext(request);if(!ctx)return NextResponse.json({error:"Sign in first."},{status:401});
 const body=await request.json().catch(()=>({})) as {checkoutId?:string;reference?:string};
 const ref=(body.reference||body.checkoutId||"").trim();
 if(!ref||ref.length>200)return NextResponse.json({status:"unknown",error:"No checkout to check."},{status:400});
 let tx:any;try{tx=await verifyFlutterwaveByReference(ref)}catch(e){if(e instanceof FlutterwaveApiError&&(e.status===404||e.status===400))return NextResponse.json({status:"stale",error:"This checkout cannot be confirmed now.",environment:currentFlutterwaveEnvironment()});return NextResponse.json({status:"unknown",error:"Could not check with Flutterwave yet."},{status:502})}
 const meta=tx.meta??{};const credits=Number(meta.credits??ref.match(/x-credit-purchase-(\d+)-/)?.[1]??0);
 const email=String(tx.customer?.email??"").toLowerCase();
 const identity=String(meta.member_id??"")===ctx.state.memberId||String(meta.credit_reference??"")===ref||String(tx.tx_ref??"")===ref;
 if(String(tx.status).toLowerCase()!=="successful")return NextResponse.json({status:"pending",environment:currentFlutterwaveEnvironment()});
 if(![100,200,500].includes(credits)||!identity||(email&&email!==ctx.session.email.toLowerCase()))return NextResponse.json({status:"unmatched",error:"This checkout does not match your account."},{status:409});
 const granted=await addPurchasedXCredits(ctx.state.memberId,credits,ref,credits/10);
 await recordBillingPayment({id:`x-credits-${ref}`,memberId:ctx.state.memberId,subscriptionId:null,environment:currentFlutterwaveEnvironment()==="live"?"live":"sandbox",kind:"x_credits",status:"paid",amount:credits/10,currency:"USD",plan:"professional",period:null}).catch(()=>undefined);
 const state=await getXCreditState(ctx.state.memberId).catch(()=>null);
 return NextResponse.json({status:"paid",granted,credits,balance:state?.balance??null,environment:currentFlutterwaveEnvironment()});
}
