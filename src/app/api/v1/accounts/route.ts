import { NextRequest, NextResponse } from "next/server";
import { authenticatePartner } from "@/lib/server/partnerApi";
import { apiError } from "@/lib/server/partnerHttp";
import { listConnectedPlatforms } from "@/lib/server/scheduled";
import { platformsForPlan, type PlanId } from "@/lib/features";

export const maxDuration = 60;

export async function GET(request: NextRequest) {
  const auth = await authenticatePartner(request, "accounts:read");
  if (!auth.ok) return apiError(auth.status, auth.code, auth.error);
  const connected: string[] = await listConnectedPlatforms(auth.auth.memberId).catch(() => []);
  const plan = auth.auth.member.plan as PlanId;
  const map: Record<string, boolean> = {
    youtube: connected.includes("youtube"),
    tiktok: connected.includes("tiktok"),
    instagram: connected.includes("instagram"),
    facebook: connected.includes("meta"),
  };
  return NextResponse.json({
    member: { id: auth.auth.member.id, email: auth.auth.member.email, name: auth.auth.member.name, plan },
    platforms: Object.entries(map).map(([platform, isConnected]) => ({
      platform,
      connected: isConnected,
      includedInPlan: platformsForPlan(plan).includes(platform as never),
      note:
        platform === "tiktok" && isConnected
          ? "Direct posts stay private until TikTok's Content Posting audit passes."
          : (platform === "instagram" || platform === "facebook") && !isConnected
            ? "Connect in Postbeam Accounts. Other members may wait for Meta verification/App Review."
            : platform === "facebook" && isConnected
              ? "Page posts automatically; no Page means profile manual-share package."
              : null,
    })),
  });
}
