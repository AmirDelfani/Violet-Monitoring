/**
 * Secret-code auth for the Violet panel.
 *
 * Single shared code (no user accounts) gates the whole panel — appropriate for
 * a self-hosted, single-instance dashboard. Auth is ENABLED only when
 * `VIOLET_AUTH_CODE` is set; unset = open (with an "unprotected" banner in the
 * UI) so behaviour never changes silently.
 *
 * Sessions are stateless: a signed cookie `<payload>.<hmac>` where payload is
 * base64url JSON `{ exp }` and the signature is HMAC-SHA256. No server-side
 * session store, so it survives restarts as long as the signing secret is
 * stable. The secret is `VIOLET_SESSION_SECRET` if set, otherwise derived from
 * a hash of the code — which means rotating the code invalidates old sessions
 * (a desirable property).
 *
 * Pure Node crypto + env, no `next/headers`: this module is imported by both
 * `proxy.ts` (Next 16 renamed middleware → proxy; Node.js runtime) and the
 * `/api/auth/*` route handlers. Importing `node:crypto` also means an accidental
 * client import fails to bundle — a natural server-only guard.
 */

import { createHmac, createHash, timingSafeEqual } from "node:crypto";

export const COOKIE_NAME = "violet_session";

const DEFAULT_TTL_HOURS = 168; // 7 days

function authCode(): string {
  return process.env.VIOLET_AUTH_CODE?.trim() ?? "";
}

/** Auth is enforced only when a non-empty secret code is configured. */
export function authEnabled(): boolean {
  return authCode().length > 0;
}

/** Session lifetime in seconds (cookie max-age + token expiry). */
export function sessionTtlSeconds(): number {
  const raw = Number(process.env.VIOLET_SESSION_TTL_H);
  const hours = Number.isFinite(raw) && raw > 0 ? raw : DEFAULT_TTL_HOURS;
  return Math.round(hours * 3600);
}

/** HMAC signing key: explicit secret, else derived from the code. */
function signingKey(): Buffer {
  const explicit = process.env.VIOLET_SESSION_SECRET?.trim();
  if (explicit) return Buffer.from(explicit, "utf8");
  // Derived: stable across restarts, rotates with the code.
  return createHash("sha256").update(`violet-session:${authCode()}`).digest();
}

/** Constant-time string compare that tolerates differing lengths (hash first). */
function safeEqualStr(a: string, b: string): boolean {
  const ha = createHash("sha256").update(a, "utf8").digest();
  const hb = createHash("sha256").update(b, "utf8").digest();
  return timingSafeEqual(ha, hb);
}

/** Verify a submitted code against `VIOLET_AUTH_CODE` (timing-safe). */
export function checkCode(input: unknown): boolean {
  if (!authEnabled()) return false;
  if (typeof input !== "string" || input.length === 0) return false;
  return safeEqualStr(input, authCode());
}

function hmac(payloadB64: string): Buffer {
  return createHmac("sha256", signingKey()).update(payloadB64).digest();
}

/** Create a signed session token valid for the configured TTL. */
export function createSession(): string {
  const exp = Date.now() + sessionTtlSeconds() * 1000;
  const payloadB64 = Buffer.from(JSON.stringify({ exp }), "utf8").toString("base64url");
  const sig = hmac(payloadB64).toString("base64url");
  return `${payloadB64}.${sig}`;
}

/** True if the token is well-formed, correctly signed, and unexpired. */
export function verifySession(token: string | undefined | null): boolean {
  if (!token) return false;
  const dot = token.indexOf(".");
  if (dot <= 0 || dot === token.length - 1) return false;

  const payloadB64 = token.slice(0, dot);
  const sigB64 = token.slice(dot + 1);

  let provided: Buffer;
  try {
    provided = Buffer.from(sigB64, "base64url");
  } catch {
    return false;
  }
  const expected = hmac(payloadB64);
  if (provided.length !== expected.length) return false;
  if (!timingSafeEqual(provided, expected)) return false;

  try {
    const json = JSON.parse(Buffer.from(payloadB64, "base64url").toString("utf8"));
    return typeof json?.exp === "number" && json.exp > Date.now();
  } catch {
    return false;
  }
}
