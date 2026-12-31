import { NextRequest, NextResponse } from "next/server";
import { billingStatusPayload, requireBillingContext } from "@/lib/server/billing";
import { currentFlutterwaveEnvironment, flutterwaveConfigured } from "@/lib/server/flutterwave";
export async function GET(request:NextRequest){const ctx=await requireBillingContext(request);if(!ctx)return NextResponse.json({signedIn:false,configured:flutterwaveConfigured(),environment:currentFlutterwaveEnvironment(),payments:[]},{headers:{"Cache-Control":"no-store"}});return NextResponse.json({signedIn:true,isOwner:ctx.isOwner,...await billingStatusPayload(ctx.state)},{headers:{"Cache-Control":"no-store"}})}
