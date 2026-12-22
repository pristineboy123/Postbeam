import { NextRequest, NextResponse } from "next/server";
import {
  featureInfo,
  normalizePlan,
  planHasFeature,
  planHasPlatform,
  FEATURE_MIN_PLAN,
  PLATFORM_MIN_PLAN,
  type FeatureId,
  type PlanId,
} from "@/lib/features";
import { platformInfo, type PlatformId } from "@/lib/types";
import { getGoogleAuthConfig, readSession } from "./auth";
import { getMemberForSession } from "./db";

export interface MemberPlan {
  plan: PlanId;
  signedIn: boolean;
  isOwner: boolean;
  blocked: boolean;
}

export async function resolveMemberPlan(request: NextRequest): Promise<MemberPlan> {
  const config = getGoogleAuthConfig(request);
  const session = await readSession(request, config).catch(() => null);
  if (!session) return { plan: "free", signedIn: false, isOwner: false, blocked: false };
  const isOwner = session.email.toLowerCase() === config.ownerEmail.toLowerCase();
  if (isOwner) return { plan: "professional", signedIn: true, isOwner: true, blocked: false };
  const member = await getMemberForSession(session).catch(() => null);
  if (!member) return { plan: "free", signedIn: true, isOwner: false, blocked: false };
  return {
    plan: normalizePlan(member.plan),
    signedIn: true,
    isOwner: false,
    blocked: member.blocked,
  };
}

function blockedResponse(): NextResponse {
  return NextResponse.json(
    { error: "Your Postbeam account is suspended. Contact support at postbeamhq@gmail.com.", code: "account_blocked" },
    { status: 403 },
  );
}

function upgradeResponse(currentPlan: PlanId, requiredPlan: PlanId, what: string): NextResponse {
  const name = requiredPlan.charAt(0).toUpperCase() + requiredPlan.slice(1);
  return NextResponse.json(
    {
      error: `${what} is on the ${name} plan. Upgrade to use it.`,
      code: "upgrade_required",
      currentPlan,
      requiredPlan,
      upgradeUrl: "/billing",
    },
    { status: 403 },
  );
}

export async function requirePlatform(
  request: NextRequest,
  platform: PlatformId,
): Promise<NextResponse | null> {
  const member = await resolveMemberPlan(request);
  if (member.blocked) return blockedResponse();
  if (!planHasPlatform(member.plan, platform)) {
    return upgradeResponse(member.plan, PLATFORM_MIN_PLAN[platform], platformInfo(platform).name);
  }
  return null;
}

export async function requireFeature(
  request: NextRequest,
  feature: FeatureId,
): Promise<NextResponse | null> {
  const member = await resolveMemberPlan(request);
  if (member.blocked) return blockedResponse();
  if (!planHasFeature(member.plan, feature)) {
    return upgradeResponse(member.plan, FEATURE_MIN_PLAN[feature], featureInfo(feature).label);
  }
  return null;
}

export async function connectGateRedirect(
  request: NextRequest,
  platform: PlatformId,
  siteUrl: string,
): Promise<NextResponse | null> {
  const member = await resolveMemberPlan(request);
  if (member.blocked) {
    return NextResponse.redirect(new URL("/?blocked=1", siteUrl));
  }
  if (!planHasPlatform(member.plan, platform)) {
    return NextResponse.redirect(
      new URL(`/billing?locked=${platform}`, siteUrl),
    );
  }
  return null;
}
