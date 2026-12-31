import { NextRequest, NextResponse } from "next/server";
import { requireBillingContext } from "@/lib/server/billing";
import { createFlutterwaveCheckout, flutterwaveConfigured, FlutterwaveApiError } from "@/lib/server/flutterwave";
import { checkoutCurrencyFor, creditAmount } from "@/lib/server/flutterwaveShared";
import { getMemberForSession } from "@/lib/server/db";
import { xCreditPack } from "@/lib/xCredits";
export async function POST(request:NextRequest){
 const ctx=await requireBillingContext(request);if(!ctx)return NextResponse.json({error:"Sign in with Google first."},{status:401});
 const member=await getMemberForSession(ctx.session).catch(()=>null);
 if((ctx.isOwner?"professional":member?.plan??ctx.state.plan)!=="professional")return NextResponse.json({error:"X credits are for the Pro plan only. Upgrade to Pro first."},{status:403});
 if(!flutterwaveConfigured())return NextResponse.json({error:"Payments are not configured yet — nothing was charged."},{status:503});
 const body=await request.json().catch(()=>({})) as {credits?:number;currency?:string};
 const pack=xCreditPack(body.credits);if(!pack)return NextResponse.json({error:"Choose 100, 200 or 500 credits."},{status:400});
 const currency=checkoutCurrencyFor(body.currency);
 const creditReference=`x-credit-purchase-${pack.credits}-${crypto.randomUUID()}`;
 try{const checkout=await createFlutterwaveCheckout({amount:creditAmount(pack.priceUsd,currency),currency,email:ctx.session.email,name:ctx.session.name,txRef:creditReference,redirectUrl:`${ctx.siteUrl}/billing/success?kind=x_credits&credits=${pack.credits}`,title:`Postbeam X credits — ${pack.credits}`,description:"One-time purchase, no subscription.",meta:{kind:"x_credits",member_id:ctx.state.memberId,credits:String(pack.credits),credit_reference:creditReference}});
 return NextResponse.json({checkoutUrl:checkout.checkoutUrl,checkoutId:creditReference,creditReference,credits:pack.credits});
 }catch(e){return NextResponse.json({error:e instanceof FlutterwaveApiError?`Flutterwave could not start checkout: ${e.message}`:"Checkout could not be started. Nothing was charged."},{status:502})}
}
