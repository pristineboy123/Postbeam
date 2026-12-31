import { NextResponse } from "next/server";
export async function POST(){return NextResponse.json({error:"The stay offer is no longer available."},{status:410})}
