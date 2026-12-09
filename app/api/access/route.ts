import { createHmac } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { isMockMode } from "@/lib/presentation-coach/service";
import { codeMatches, cookieOptions, createSessionToken, SESSION_COOKIE, sessionFromCookieHeader, type Role } from "@/lib/security/session";
import { keys } from "@/lib/usage/limits";
import { usageStoreFor } from "@/lib/usage/store";

/**
 * Wrong codes allowed per client per hour (brute-force protection). Only wrong
 * codes count: a whole class signs in from one university network (one shared
 * IP address), so successful sign-ins must never use up the allowance.
 */
const FAILED_ATTEMPTS_PER_HOUR = 30;

/**
 * Who is trying (for brute-force throttling), without storing IP addresses:
 * a keyed hash of the client IP, so the shared Redis never holds an IP.
 */
function clientKey(request: Request, secret: string | undefined): string {
  const ip = (request.headers.get("x-forwarded-for")?.split(",")[0] ?? request.headers.get("x-real-ip") ?? "unknown").trim();
  return createHmac("sha256", secret || "survey-presentation-studio").update(ip).digest("hex").slice(0, 20);
}

/** Whether an access code is needed, and whether this browser already has access. */
export async function GET(request: NextRequest) {
  const env = process.env;
  const session = sessionFromCookieHeader(request.headers.get("cookie"), env);
  return NextResponse.json({
    required: Boolean(env.CLASSROOM_ACCESS_CODE),
    role: session?.role ?? null,
    practice: isMockMode(env),
  });
}

/** Exchanges the classroom (or teacher) code for a signed session cookie. */
export async function POST(request: NextRequest) {
  const env = process.env;
  let body: { code?: unknown; role?: unknown };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid request." }, { status: 400 });
  }
  const role: Role = body.role === "teacher" ? "teacher" : "student";
  const configured = role === "teacher" ? env.TEACHER_ACCESS_CODE : env.CLASSROOM_ACCESS_CODE;
  if (!configured) return NextResponse.json({ error: "Access codes are not set up yet." }, { status: 503 });

  const store = usageStoreFor(env);
  const failKey = keys.loginFailures(clientKey(request, env.SESSION_SECRET), new Date().toISOString().slice(0, 13));
  try {
    if ((await store.get(failKey)) >= FAILED_ATTEMPTS_PER_HOUR) {
      return NextResponse.json({ error: "Too many wrong codes. Please wait an hour and try again." }, { status: 429 });
    }
  } catch {
    // If the store is down we still check the code; the AI routes themselves fail closed.
  }

  if (!codeMatches(body.code, configured)) {
    await store.incr(failKey, 1, 3600).catch(() => undefined);
    return NextResponse.json({ error: "That code is not correct." }, { status: 401 });
  }
  const created = createSessionToken(role, env);
  if (!created) return NextResponse.json({ error: "Access is not set up yet (missing SESSION_SECRET)." }, { status: 503 });

  const res = NextResponse.json({ ok: true, role });
  res.cookies.set(SESSION_COOKIE, created.token, cookieOptions(env));
  return res;
}

/** Signs out (removes the session cookie). */
export async function DELETE() {
  const res = NextResponse.json({ ok: true });
  res.cookies.set(SESSION_COOKIE, "", { ...cookieOptions(process.env), maxAge: 0 });
  return res;
}
