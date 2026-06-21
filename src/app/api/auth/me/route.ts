import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { authEnabled, verifySession, COOKIE_NAME } from "@/lib/auth";

export const dynamic = "force-dynamic";

// GET → { authEnabled, authenticated } so the UI can show a login/logout state
// and the "panel unprotected" banner. This route is exempt from the proxy gate
// (matcher excludes /api/auth) so it's always reachable.
export async function GET(req: NextRequest) {
  const enabled = authEnabled();
  const authenticated = enabled ? verifySession(req.cookies.get(COOKIE_NAME)?.value) : true;
  return NextResponse.json(
    { authEnabled: enabled, authenticated },
    { headers: { "cache-control": "no-store" } },
  );
}
