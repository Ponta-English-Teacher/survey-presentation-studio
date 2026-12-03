import { NextRequest, NextResponse } from "next/server";
import OpenAI from "openai";

/**
 * Cost protection for routes that call the paid OpenAI API.
 *
 * - createOpenAIClient(): automatic SDK retries are disabled (maxRetries: 0),
 *   so a failed request can never silently become several paid requests.
 * - guardAiRequest(): kill switch, request size cap and per-IP rate limit,
 *   checked BEFORE any paid call is made.
 *
 * Limitations (deliberate, keep it simple): the rate limiter lives in server
 * memory, so on serverless hosting it is per warm instance and best-effort.
 * It reduces accidental and casual abuse; it is not a hard global cap.
 *
 * Environment variables (all optional):
 *   AI_DISABLED=1                  refuse every AI request (kill switch)
 *   AI_RATE_LIMIT_PER_HOUR=300     max AI requests per client IP per hour
 *                                  (default is generous because a whole class
 *                                  may share one school IP address)
 */

export function createOpenAIClient(): OpenAI {
  // No automatic retries (a failure never becomes several paid requests) and a firm timeout.
  return new OpenAI({ maxRetries: 0, timeout: 240_000 });
}

/**
 * Legacy endpoints (old Builder, PDF Review, Speaker Notes, finding
 * interpretation) are not part of the four-stage workflow. Their paid AI
 * calls are disabled; the original handlers are kept in the files for reference.
 */
export function legacyAiDisabled(): NextResponse {
  return NextResponse.json(
    { error: "This feature has been retired. It is no longer part of the app.", code: "retired" },
    { status: 410 }
  );
}

/**
 * A client that is only created when a route first uses it. Creating the
 * OpenAI client throws when OPENAI_API_KEY is missing, so creating it at
 * module load broke `next build` on machines without a key.
 */
export function lazyOpenAIClient(): OpenAI {
  let real: OpenAI | null = null;
  return new Proxy({} as OpenAI, {
    get(_target, prop) {
      real ??= createOpenAIClient();
      const value = Reflect.get(real, prop, real);
      return typeof value === "function" ? value.bind(real) : value;
    },
  });
}

const WINDOW_MS = 60 * 60 * 1000;
const hits = new Map<string, number[]>();

function rateLimitPerHour(): number {
  const n = Number(process.env.AI_RATE_LIMIT_PER_HOUR);
  return Number.isFinite(n) && n > 0 ? n : 300;
}

function clientKey(request: NextRequest): string {
  const fwd = request.headers.get("x-forwarded-for");
  return (fwd?.split(",")[0] ?? request.headers.get("x-real-ip") ?? "unknown").trim();
}

/**
 * Returns a NextResponse to send back if the request must be refused,
 * or null if it may proceed.
 *
 * @param maxBytes maximum allowed request body size (from Content-Length)
 */
export function guardAiRequest(
  request: NextRequest,
  maxBytes = 1_000_000
): NextResponse | null {
  if (process.env.AI_DISABLED === "1" || process.env.AI_DISABLED === "true") {
    return NextResponse.json(
      { error: "AI features are temporarily disabled." },
      { status: 503 }
    );
  }

  const length = Number(request.headers.get("content-length"));
  if (Number.isFinite(length) && length > maxBytes) {
    return NextResponse.json(
      { error: "Request is too large." },
      { status: 413 }
    );
  }

  const now = Date.now();
  const key = clientKey(request);
  const recent = (hits.get(key) ?? []).filter((t) => now - t < WINDOW_MS);
  if (recent.length >= rateLimitPerHour()) {
    hits.set(key, recent);
    return NextResponse.json(
      { error: "Too many AI requests. Please wait a while and try again." },
      { status: 429 }
    );
  }
  recent.push(now);
  hits.set(key, recent);

  // Keep the map from growing without bound.
  if (hits.size > 5000) {
    for (const [k, ts] of hits) {
      if (ts.every((t) => now - t >= WINDOW_MS)) hits.delete(k);
    }
  }

  return null;
}
