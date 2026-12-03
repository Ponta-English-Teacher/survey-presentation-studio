/**
 * Classroom access: one shared code for students, a separate code for the
 * teacher, no individual accounts.
 *
 * After a correct code the server sets an HttpOnly, signed (HMAC-SHA256)
 * session cookie. The cookie holds only a random session id, the role and an
 * expiry — nothing secret — and cannot be forged without SESSION_SECRET.
 *
 * Environment variables:
 *   CLASSROOM_ACCESS_CODE   shared student code
 *   TEACHER_ACCESS_CODE     teacher code (usage page)
 *   SESSION_SECRET          long random string (at least 32 characters)
 *   ACCESS_SESSION_DAYS     how long a session lasts (default 21)
 */
import { createHash, createHmac, randomUUID, timingSafeEqual } from "node:crypto";

export type Env = Record<string, string | undefined>;
export type Role = "student" | "teacher";

export interface SessionClaims {
  sid: string;
  role: Role;
  /** Expiry, in milliseconds since 1970. */
  exp: number;
}

export const SESSION_COOKIE = "sps_session";
export const MIN_SECRET_LENGTH = 32;

export function sessionSecret(env: Env): string | null {
  const s = env.SESSION_SECRET ?? "";
  return s.length >= MIN_SECRET_LENGTH ? s : null;
}

export function sessionDays(env: Env): number {
  const n = Number(env.ACCESS_SESSION_DAYS);
  return Number.isFinite(n) && n > 0 ? Math.min(n, 120) : 21;
}

function sign(payload: string, secret: string): string {
  return createHmac("sha256", secret).update(payload).digest("base64url");
}

export function createSessionToken(role: Role, env: Env, now = Date.now()): { token: string; claims: SessionClaims } | null {
  const secret = sessionSecret(env);
  if (!secret) return null;
  const claims: SessionClaims = { sid: randomUUID(), role, exp: now + sessionDays(env) * 86_400_000 };
  const payload = Buffer.from(JSON.stringify(claims)).toString("base64url");
  return { token: `${payload}.${sign(payload, secret)}`, claims };
}

export function verifySessionToken(token: string | undefined, env: Env, now = Date.now()): SessionClaims | null {
  const secret = sessionSecret(env);
  if (!secret || !token) return null;
  const [payload, sig] = token.split(".");
  if (!payload || !sig) return null;
  const expected = Buffer.from(sign(payload, secret));
  const given = Buffer.from(sig);
  if (expected.length !== given.length || !timingSafeEqual(expected, given)) return null;
  try {
    const c = JSON.parse(Buffer.from(payload, "base64url").toString()) as SessionClaims;
    if (typeof c.sid !== "string" || (c.role !== "student" && c.role !== "teacher") || typeof c.exp !== "number") return null;
    return c.exp > now ? c : null;
  } catch {
    return null;
  }
}

/** Constant-time comparison of a typed code with the configured one (case and spaces ignored). */
export function codeMatches(given: unknown, configured: string | undefined): boolean {
  if (typeof given !== "string" || !configured) return false;
  const norm = (s: string) => createHash("sha256").update(s.trim().toLowerCase()).digest();
  return timingSafeEqual(norm(given), norm(configured));
}

/** Reads the session from a Cookie header value. */
export function sessionFromCookieHeader(cookieHeader: string | null, env: Env, now = Date.now()): SessionClaims | null {
  const match = (cookieHeader ?? "").split(/;\s*/).find((c) => c.startsWith(`${SESSION_COOKIE}=`));
  return verifySessionToken(match ? decodeURIComponent(match.slice(SESSION_COOKIE.length + 1)) : undefined, env, now);
}

export function cookieOptions(env: Env) {
  return {
    httpOnly: true,
    sameSite: "lax" as const,
    secure: env.NODE_ENV === "production",
    path: "/",
    maxAge: sessionDays(env) * 86_400,
  };
}
