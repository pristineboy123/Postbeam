import { NextResponse, type NextRequest } from "next/server";
import { getGoogleAuthConfig, readSession } from "@/lib/server/auth";

// App pages are members-only: signed-out visitors go to the landing page
// sign-in first. Public pages (landing, changelog, status, privacy, terms,
// security, link-in-bio) are not matched here and stay open. Admin keeps its
// own owner-only page-not-found gate.
export async function middleware(request: NextRequest) {
  const session = await readSession(request, getGoogleAuthConfig(request));
  if (session) return NextResponse.next();
  const url = request.nextUrl.clone();
  url.pathname = "/";
  url.search = "?auth=required";
  return NextResponse.redirect(url);
}

export const config = {
  matcher: [
    "/dashboard/:path*",
    "/create/:path*",
    "/accounts/:path*",
    "/calendar/:path*",
    "/posts/:path*",
    "/billing/:path*",
    "/analytics/:path*",
    "/referrals/:path*",
    "/support/:path*",
    "/profile/:path*",
  ],
};
