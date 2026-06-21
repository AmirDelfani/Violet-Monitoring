/**
 * Proxy — Next.js 16's renamed Middleware (file convention `middleware.ts` →
 * `proxy.ts`, function `middleware` → `proxy`; runs on the Node.js runtime,
 * which is why `src/lib/auth.ts` can use `node:crypto` directly).
 *
 * Gate the whole panel behind the secret-code session when `VIOLET_AUTH_CODE`
 * is set. Unauthenticated requests:
 *   - pages  → redirect to /login?next=<path>
 *   - /api/* → 401 JSON (no redirect; clients expect data)
 *
 * When auth is disabled (no code set) this is a no-op and every request passes
 * through unchanged. The matcher already excludes /login, /api/auth/*, and
 * static assets so the login flow and styling are always reachable.
 */

import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { authEnabled, verifySession, COOKIE_NAME } from "@/lib/auth";

export function proxy(request: NextRequest) {
  // No code configured → panel is open (unchanged behaviour).
  if (!authEnabled()) return NextResponse.next();

  const token = request.cookies.get(COOKIE_NAME)?.value;
  if (verifySession(token)) return NextResponse.next();

  const { pathname, search } = request.nextUrl;

  // API calls get a clean 401 rather than an HTML redirect.
  if (pathname.startsWith("/api/")) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }

  // Pages → bounce to login, preserving where the user was headed.
  const loginUrl = new URL("/login", request.nextUrl);
  loginUrl.searchParams.set("next", pathname + search);
  return NextResponse.redirect(loginUrl);
}

export const config = {
  // Run on everything EXCEPT the login page, the auth endpoints, and static
  // assets (so CSS/JS/the icon load on the login screen, and the login API is
  // reachable while logged out).
  matcher: ["/((?!login|api/auth|_next/static|_next/image|favicon.ico|icon.svg).*)"],
};
