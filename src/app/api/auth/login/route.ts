import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { checkCode, createSession, sessionTtlSeconds, authEnabled, COOKIE_NAME } from "@/lib/auth";

export const dynamic = "force-dynamic";

/** Whether this request arrived over HTTPS (direct or via a reverse proxy). */
function isHttps(req: NextRequest): boolean {
  const fwd = req.headers.get("x-forwarded-proto");
  if (fwd) return fwd.split(",")[0].trim() === "https";
  return req.nextUrl.protocol === "https:";
}

// Brute-force throttle (single instance, in-memory), keyed by CLIENT IP so a
// flood from an attacker's address can't lock the operator out (different IP).
// The IP is the X-Forwarded-For first hop (set by the bundled Caddy / any
// reverse proxy), else X-Real-IP, else a shared "direct" bucket. Only FAILED
// guesses count and a correct code clears that client's bucket; once a client
// hits LIMIT in WINDOW, its further attempts are refused for the rest of the
// window — bounding guessing regardless of the (strong) code's length.
const LIMIT = 10;
const WINDOW_MS = 60_000;
const MAX_BUCKETS = 1024; // cap memory if an attacker rotates IPs
const RL = Symbol.for("violet.auth.login.rl");
interface Bucket {
  count: number;
  start: number;
}
function buckets(): Map<string, Bucket> {
  const g = globalThis as { [RL]?: Map<string, Bucket> };
  if (!g[RL]) g[RL] = new Map();
  return g[RL]!;
}
function clientKey(req: NextRequest): string {
  // Use the LAST X-Forwarded-For hop: that's the address the trusted reverse
  // proxy (the bundled Caddy) observed and appended, which a client can't spoof.
  // The leftmost entries are client-supplied and forgeable. No proxy ⇒ a shared
  // "direct" bucket (direct exposure is discouraged; put it behind Caddy).
  const xff = req.headers.get("x-forwarded-for");
  if (xff) {
    const hops = xff.split(",").map((s) => s.trim()).filter(Boolean);
    if (hops.length) return hops[hops.length - 1];
  }
  return req.headers.get("x-real-ip")?.trim() || "direct";
}
function bucketFor(req: NextRequest, now: number): Bucket {
  const m = buckets();
  if (m.size > MAX_BUCKETS) {
    for (const [k, b] of m) if (now - b.start >= WINDOW_MS) m.delete(k);
  }
  const key = clientKey(req);
  let b = m.get(key);
  if (!b || now - b.start >= WINDOW_MS) {
    b = { count: 0, start: now };
    m.set(key, b);
  }
  return b;
}

// POST { code } → set a signed session cookie on success.
export async function POST(req: NextRequest) {
  // If no code is configured the panel is open; nothing to log into.
  if (!authEnabled()) {
    return NextResponse.json({ ok: true, authEnabled: false });
  }

  const now = Date.now();
  const b = bucketFor(req, now);
  if (b.count >= LIMIT) {
    return NextResponse.json(
      { ok: false, error: "rate_limited" },
      { status: 429, headers: { "retry-after": "60" } },
    );
  }

  let body: { code?: unknown };
  try {
    body = (await req.json()) as { code?: unknown };
  } catch {
    return NextResponse.json({ ok: false, error: "bad_json" }, { status: 400 });
  }

  if (!checkCode(body?.code)) {
    b.count += 1;
    await new Promise((r) => setTimeout(r, 300)); // small delay slows automated guessing
    return NextResponse.json({ ok: false, error: "invalid_code" }, { status: 401 });
  }

  b.count = 0; // success — clear this client's throttle
  const res = NextResponse.json({ ok: true });
  res.cookies.set(COOKIE_NAME, createSession(), {
    httpOnly: true,
    sameSite: "lax",
    secure: isHttps(req), // do NOT force Secure: the panel is often plain HTTP on a LAN
    path: "/",
    maxAge: sessionTtlSeconds(),
  });
  return res;
}
