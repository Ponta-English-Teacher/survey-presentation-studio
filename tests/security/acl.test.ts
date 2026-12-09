/**
 * Compatibility with the shared Upstash database and its restricted ACL user:
 * keys "survey-presentation-studio:*" only, and only INCRBY, EXPIRE, GET,
 * HINCRBY and HGETALL. A fake Upstash REST server enforces exactly that and
 * already holds another app's data, which must never change.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { protectAiRoute } from "../../lib/ai-protection";
import type { ChatClient } from "../../lib/presentation-coach/service";
import { createSessionToken, SESSION_COOKIE } from "../../lib/security/session";
import { recordPractice, recordUsage, reserveRequest, usageConfig, usageSummary } from "../../lib/usage/limits";
import { ALLOWED_COMMANDS, assertAllowed, RedisRestStore, usageStoreFor } from "../../lib/usage/store";

const PREFIX = "survey-presentation-studio:";
const OTHER_APP = { "ew-demo-platform:users:1": "alice", "ew-demo-platform:counter": "42" };

/** Minimal Upstash REST /pipeline with an ACL like the one configured. */
function fakeUpstash() {
  const strings = new Map<string, string>(Object.entries(OTHER_APP));
  const hashes = new Map<string, Map<string, string>>();
  const ttl = new Map<string, number>();
  const log: (string | number)[][] = [];
  const fetchFn = vi.fn(async (url: string, init: RequestInit) => {
    expect(url.endsWith("/pipeline")).toBe(true);
    const cmds = JSON.parse(String(init.body)) as (string | number)[][];
    const results = cmds.map((c) => {
      log.push(c);
      const [name, key] = [String(c[0]).toUpperCase(), String(c[1])];
      if (!(ALLOWED_COMMANDS as readonly string[]).includes(name)) return { error: `NOPERM this user has no permissions to run the '${name}' command` };
      if (!key.startsWith(PREFIX)) return { error: "NOPERM this user has no permissions to access one of the keys used as arguments" };
      switch (name) {
        case "INCRBY": {
          const v = Number(strings.get(key) ?? 0) + Number(c[2]);
          strings.set(key, String(v));
          return { result: v };
        }
        case "EXPIRE":
          if (c[3] === "NX" && ttl.has(key)) return { result: 0 };
          ttl.set(key, Number(c[2]));
          return { result: 1 };
        case "GET":
          return { result: strings.get(key) ?? null };
        case "HINCRBY": {
          const h = hashes.get(key) ?? new Map();
          const v = Number(h.get(String(c[2])) ?? 0) + Number(c[3]);
          h.set(String(c[2]), String(v));
          hashes.set(key, h);
          return { result: v };
        }
        case "HGETALL":
          return { result: [...(hashes.get(key) ?? new Map()).entries()].flat() };
      }
      return { error: "unexpected" };
    });
    return new Response(JSON.stringify(results));
  });
  return { fetchFn, strings, hashes, ttl, log };
}

const SECRET = "a".repeat(40);
const ENV = {
  UPSTASH_REDIS_REST_URL: "https://fake.upstash.io",
  UPSTASH_REDIS_REST_TOKEN: "restricted-token",
  CLASSROOM_ACCESS_CODE: "class-code",
  TEACHER_ACCESS_CODE: "teacher-code",
  SESSION_SECRET: SECRET,
};

describe("the Redis store never leaves its prefix", () => {
  it("refuses other commands and keys before sending anything", () => {
    for (const bad of [["DEL", `${PREFIX}x`], ["FLUSHALL"], ["KEYS", "*"], ["SCAN", 0], ["SET", `${PREFIX}x`, 1]]) {
      expect(() => assertAllowed([bad], PREFIX)).toThrow(/not allowed/);
    }
    expect(() => assertAllowed([["GET", "ew-demo-platform:counter"]], PREFIX)).toThrow(/outside/);
    expect(() => assertAllowed([["GET", PREFIX]], PREFIX)).toThrow(/outside/);
    expect(() => assertAllowed([["GET", `${PREFIX}ai:total`]], PREFIX)).not.toThrow();
  });

  it("an invalid prefix makes every command fail (live AI then fails closed), with no request sent", async () => {
    const { fetchFn } = fakeUpstash();
    for (const prefix of ["", "no-colon", "*:", "a b:"]) {
      const store = new RedisRestStore("https://fake", "t", prefix, fetchFn as unknown as typeof fetch);
      await expect(store.incr("ai:total")).rejects.toThrow(/invalid key prefix/);
    }
    expect(fetchFn).not.toHaveBeenCalled();
  });

  it("uses the default prefix that matches the ACL", () => {
    expect((usageStoreFor(ENV) as RedisRestStore).prefix).toBe(PREFIX);
    expect((usageStoreFor({ ...ENV, USAGE_KEY_PREFIX: "other-app:" }) as RedisRestStore).prefix).toBe("other-app:");
  });
});

describe("full usage flow under the restricted ACL", () => {
  it("limits, recording and the teacher summary all work, and the other app's data is untouched", async () => {
    const up = fakeUpstash();
    const store = new RedisRestStore("https://fake.upstash.io", "t", PREFIX, up.fetchFn as unknown as typeof fetch);
    const cfg = usageConfig({ AI_LIMIT_SESSION_PER_DAY: "2" });
    expect((await reserveRequest(store, cfg, "s1")).ok).toBe(true);
    await recordUsage(store, "coach", { inputTokens: 1000, outputTokens: 200 });
    expect((await reserveRequest(store, cfg, "s1")).ok).toBe(true);
    expect(await reserveRequest(store, cfg, "s1")).toEqual({ ok: false, reason: "session_day" });
    await recordPractice(store, "express");
    const s = await usageSummary(store, cfg, ["coach", "express"]);
    expect(s.used.total).toBe(2);
    expect(s.byFeature.coach).toMatchObject({ requests: 1, inputTokens: 1000, outputTokens: 200 });
    expect(s.byFeature.express.practice).toBe(1);

    expect(up.log.every(([, key]) => String(key).startsWith(PREFIX))).toBe(true);
    expect(new Set(up.log.map(([n]) => n))).toEqual(new Set(["INCRBY", "EXPIRE", "GET", "HINCRBY", "HGETALL"]));
    for (const [k, v] of Object.entries(OTHER_APP)) expect(up.strings.get(k)).toBe(v);
    // Daily counters expire; the project total does not.
    expect([...up.ttl.keys()].every((k) => k.includes(":ai:session:") || k.includes(":ai:day:"))).toBe(true);
  });
});

describe("routes against the restricted ACL (fake Upstash, no network)", () => {
  let up: ReturnType<typeof fakeUpstash>;
  beforeEach(() => {
    up = fakeUpstash();
    vi.stubGlobal("fetch", up.fetchFn);
    for (const [k, v] of Object.entries(ENV)) vi.stubEnv(k, v);
    vi.stubEnv("OPENAI_API_KEY", "");
    vi.stubEnv("AI_MOCK", "1");
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  const post = (url: string, body: unknown, cookie?: string) =>
    new NextRequest(`http://localhost${url}`, {
      method: "POST",
      headers: { "content-type": "application/json", "x-forwarded-for": "203.0.113.7", ...(cookie ? { cookie } : {}) },
      body: JSON.stringify(body),
    });

  it("login throttling stores a hashed client id, never the IP address", async () => {
    const { POST } = await import("../../app/api/access/route");
    expect((await POST(post("/api/access", { code: "wrong" }))).status).toBe(401);
    const loginKeys = [...up.strings.keys()].filter((k) => k.includes(":ai:loginfail:"));
    expect(loginKeys).toHaveLength(1);
    expect(loginKeys[0].startsWith(`${PREFIX}ai:loginfail:`)).toBe(true);
    expect(loginKeys[0]).not.toContain("203.0.113.7");
  });

  it("teacher page: storage check passes (write + read) in practice mode", async () => {
    const { GET } = await import("../../app/api/usage/route");
    const cookie = `${SESSION_COOKIE}=${encodeURIComponent(createSessionToken("teacher", ENV)!.token)}`;
    const r = await GET(new NextRequest("http://localhost/api/usage", { headers: { cookie } }));
    expect(r.status).toBe(200);
    expect(await r.json()).toMatchObject({ storageCheck: "ok", storage: "redis", mode: "practice" });
  });

  it("practice mode with an access code: AI routes need the code, answer free, and record practice under the prefix", async () => {
    const { POST } = await import("../../app/api/express-comment/route");
    const body = { text: "this is interesting", slideTitle: "t", facts: [] };
    expect((await POST(post("/api/express-comment", body))).status).toBe(401);
    const cookie = `${SESSION_COOKIE}=${encodeURIComponent(createSessionToken("student", ENV)!.token)}`;
    const r = await POST(post("/api/express-comment", body, cookie));
    expect(r.status).toBe(200);
    expect((await r.json()).source).toBe("mock");
    expect(up.hashes.get(`${PREFIX}ai:stats`)?.get("express.practice")).toBe("1");
    expect(up.strings.get(`${PREFIX}ai:total`)).toBeUndefined(); // practice uses no allowance
  });

  it("live mode (fake OpenAI client) passes every check and counts under the prefix", async () => {
    const env = { ...ENV, OPENAI_API_KEY: "sk-test-not-real" };
    const store = usageStoreFor(env);
    const create = vi.fn(async () => ({ choices: [{ message: { content: "{}" } }], usage: { prompt_tokens: 10, completion_tokens: 5 } }));
    const client = { chat: { completions: { create } } } as unknown as ChatClient;
    const cookie = `${SESSION_COOKIE}=${encodeURIComponent(createSessionToken("student", env)!.token)}`;
    const r = await protectAiRoute(
      new Request("http://localhost/api/x", { method: "POST", headers: { "content-type": "application/json", cookie }, body: JSON.stringify({ t: 1 }) }),
      {
        feature: "advice",
        maxBodyBytes: 1000,
        parse: (b) => b as { t: number },
        invalidMessage: "x",
        promptChars: () => 10,
        run: async (_i, ctx) => (ctx.mode === "ai" ? ctx.createClient().chat.completions.create({}) : null),
        env,
        store,
        createClient: () => client,
      }
    );
    expect(r.status).toBe(200);
    expect(create).toHaveBeenCalledTimes(1);
    expect(up.strings.get(`${PREFIX}ai:total`)).toBe("1");
    expect(up.log.some(([, k]) => !String(k).startsWith(PREFIX))).toBe(false);
  });
});
