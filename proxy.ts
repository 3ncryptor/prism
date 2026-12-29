import { NextResponse, type NextFetchEvent, type NextRequest } from "next/server";
import { auth } from "@/lib/auth/config";
import { isProtectedPath, resolveProtectedRouteRedirect } from "@/lib/auth/routeGuard";
import { buildPageCsp } from "@/lib/config/securityHeaders";
import type { UserRole } from "@/lib/schemas/user";

/** Next.js reads the nonce from the request's copy of the header; the browser enforces the response's copy. */
function continueWithCsp(request: NextRequest): NextResponse {
  const nonce = Buffer.from(crypto.randomUUID()).toString("base64");
  const csp = buildPageCsp(nonce, { isDev: process.env.NODE_ENV === "development" });

  const headers = new Headers(request.headers);
  headers.set("x-nonce", nonce);
  headers.set("Content-Security-Policy", csp);

  const response = NextResponse.next({ request: { headers } });
  response.headers.set("Content-Security-Policy", csp);
  return response;
}

function guard(request: NextRequest, role: UserRole | undefined): NextResponse {
  const redirectTo = resolveProtectedRouteRedirect({ pathname: request.nextUrl.pathname, role });
  return redirectTo ? NextResponse.redirect(new URL(redirectTo, request.nextUrl)) : continueWithCsp(request);
}

const guardWithSession = auth((request) => guard(request, request.auth?.user?.role));

/** Reads the session, which needs the database, only for pages that require one. */
export default function proxy(request: NextRequest, event: NextFetchEvent) {
  if (!isProtectedPath(request.nextUrl.pathname)) return continueWithCsp(request);
  return guardWithSession(request, event as never);
}

export const config = {
  // Every page. API answers get their own policy in next.config.ts. The files in public/ are the same for everyone.
  matcher: ["/((?!api|_next/static|_next/image|icons/|email/|sw.js|offline.html|manifest.webmanifest).*)"],
};
