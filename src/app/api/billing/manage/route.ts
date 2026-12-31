import { NextResponse } from "next/server";
export async function POST(){return NextResponse.json({error:"Flutterwave has no hosted card-update page for Postbeam. Cancel in Billing and subscribe again with the new card, or contact support."},{status:400})}
