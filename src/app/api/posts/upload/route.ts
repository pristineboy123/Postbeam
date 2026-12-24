import { NextRequest, NextResponse } from "next/server";
import { handleUpload, type HandleUploadBody } from "@vercel/blob/client";
import { requireMember } from "@/lib/server/memberSession";

export const maxDuration = 60;

export async function POST(request: NextRequest) {
  const body = (await request.json().catch(() => null)) as HandleUploadBody | null;
  if (!body) return NextResponse.json({ error: "Bad upload request." }, { status: 400 });
  try {
    const result = await handleUpload({
      body,
      request,
      onBeforeGenerateToken: async (pathname) => {
        const auth = await requireMember(request);
        if (!auth) throw new Error("Sign in with Google first, then schedule your post.");
        if (auth.member?.blocked) throw new Error("Your Postbeam account is suspended.");
        if (!pathname.startsWith(`scheduled/${auth.memberId}/`)) {
          throw new Error("That upload path does not belong to your account.");
        }
        const isThumbnail = pathname.includes("/thumb-");
        return {
          allowedContentTypes: isThumbnail
            ? ["image/jpeg", "image/png", "image/webp"]
            : ["video/*"],
          maximumSizeInBytes: isThumbnail
            ? 2 * 1024 * 1024
            : 2 * 1024 * 1024 * 1024,
          addRandomSuffix: true,
          tokenPayload: auth.memberId,
        };
      },
      onUploadCompleted: async () => {
        // The client confirms the upload by creating the scheduled post;
        // nothing else to record here.
      },
    });
    return NextResponse.json(result);
  } catch (e) {
    return NextResponse.json(
      { error: e instanceof Error ? e.message : "Upload could not start." },
      { status: 400 },
    );
  }
}
