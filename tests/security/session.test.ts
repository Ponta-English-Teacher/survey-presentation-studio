import { describe, expect, it } from "vitest";
import { codeMatches, createSessionToken, sessionFromCookieHeader, SESSION_COOKIE, verifySessionToken } from "../../lib/security/session";

const env = { SESSION_SECRET: "x".repeat(40) };

describe("signed sessions", () => {
  it("round-trips a valid session", () => {
    const t = createSessionToken("student", env, 1_000)!;
    expect(verifySessionToken(t.token, env, 2_000)).toEqual(t.claims);
    expect(t.claims.exp).toBe(1_000 + 21 * 86_400_000);
  });

  it("rejects tampered, forged, expired and wrongly-signed tokens", () => {
    const t = createSessionToken("student", env, 1_000)!;
    const [payload, sig] = t.token.split(".");
    const forged = Buffer.from(JSON.stringify({ ...t.claims, role: "teacher" })).toString("base64url");
    expect(verifySessionToken(`${forged}.${sig}`, env, 2_000)).toBeNull();
    expect(verifySessionToken(`${payload}.${sig.slice(0, -2)}xx`, env, 2_000)).toBeNull();
    expect(verifySessionToken(t.token, env, t.claims.exp + 1)).toBeNull();
    expect(verifySessionToken(t.token, { SESSION_SECRET: "y".repeat(40) }, 2_000)).toBeNull();
    expect(verifySessionToken("garbage", env)).toBeNull();
    expect(verifySessionToken(undefined, env)).toBeNull();
  });

  it("refuses to work with a missing or short secret", () => {
    expect(createSessionToken("student", {})).toBeNull();
    expect(createSessionToken("student", { SESSION_SECRET: "short" })).toBeNull();
  });

  it("reads the session from a Cookie header", () => {
    const t = createSessionToken("teacher", env)!;
    expect(sessionFromCookieHeader(`a=1; ${SESSION_COOKIE}=${encodeURIComponent(t.token)}; b=2`, env)?.role).toBe("teacher");
    expect(sessionFromCookieHeader("a=1", env)).toBeNull();
    expect(sessionFromCookieHeader(null, env)).toBeNull();
  });
});

describe("access codes", () => {
  it("match case- and space-insensitively, and never when unset", () => {
    expect(codeMatches(" Blue-Sky ", "blue-sky")).toBe(true);
    expect(codeMatches("blue-skies", "blue-sky")).toBe(false);
    expect(codeMatches("", "blue-sky")).toBe(false);
    expect(codeMatches(123, "blue-sky")).toBe(false);
    expect(codeMatches("anything", undefined)).toBe(false);
  });
});
