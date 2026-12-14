import { describe, expect, it, vi } from "vitest";
import { dayString, estimateTokens, keys, recordPractice, recordUsage, reserveRequest, usageConfig, usageSummary } from "../../lib/usage/limits";
import { MemoryStore, RedisRestStore, usageStoreFor } from "../../lib/usage/store";

const cfg = (over: Record<string, string> = {}) => usageConfig(over);
const NOW = new Date("2026-12-03T03:00:00Z");

describe("configuration", () => {
  it("uses the provisional defaults", () => {
    expect(cfg()).toMatchObject({ perSessionDay: 30, globalDay: 300, total: 2000, model: "gpt-6-luna", timeZone: "Asia/Tokyo" });
  });
  it("reads limits, model and prices from environment variables", () => {
    expect(cfg({ AI_LIMIT_SESSION_PER_DAY: "5", AI_LIMIT_GLOBAL_PER_DAY: "50", AI_LIMIT_TOTAL: "400", OPENAI_MODEL: "gpt-4o-mini", AI_PRICE_INPUT_PER_1M: "0.15" })).toMatchObject({
      perSessionDay: 5,
      globalDay: 50,
      total: 400,
      model: "gpt-4o-mini",
      inputPer1M: 0.15,
    });
    expect(cfg({ AI_LIMIT_TOTAL: "nonsense" }).total).toBe(2000);
  });
  it("counts days in the classroom time zone", () => {
    expect(dayString(new Date("2026-12-03T16:00:00Z"), "Asia/Tokyo")).toBe("2026-12-04");
    expect(dayString(new Date("2026-12-03T16:00:00Z"), "UTC")).toBe("2026-12-03");
  });
  it("estimates tokens generously", () => {
    expect(estimateTokens(3500)).toBe(1000);
  });
});

describe("limits", () => {
  it("allows requests up to the per-session daily limit, then refuses and puts counters back", async () => {
    const store = new MemoryStore();
    const c = cfg({ AI_LIMIT_SESSION_PER_DAY: "2" });
    expect(await reserveRequest(store, c, "s1", NOW)).toEqual({ ok: true });
    expect(await reserveRequest(store, c, "s1", NOW)).toEqual({ ok: true });
    expect(await reserveRequest(store, c, "s1", NOW)).toEqual({ ok: false, reason: "session_day" });
    expect(await store.get(keys.total)).toBe(2);
    expect(await reserveRequest(store, c, "s2", NOW)).toEqual({ ok: true }); // another student is unaffected
  });

  it("enforces the whole-app daily limit across sessions (and server instances sharing the store)", async () => {
    const shared = new MemoryStore();
    const c = cfg({ AI_LIMIT_GLOBAL_PER_DAY: "2" });
    expect((await reserveRequest(shared, c, "a", NOW)).ok).toBe(true);
    expect((await reserveRequest(shared, c, "b", NOW)).ok).toBe(true);
    expect(await reserveRequest(shared, c, "c", NOW)).toEqual({ ok: false, reason: "global_day" });
    expect(await shared.get(keys.session("c", dayString(NOW, c.timeZone)))).toBe(0);
    // The next day starts fresh.
    expect((await reserveRequest(shared, c, "c", new Date("2026-12-04T03:00:00Z"))).ok).toBe(true);
  });

  it("enforces the project total", async () => {
    const store = new MemoryStore();
    const c = cfg({ AI_LIMIT_TOTAL: "1" });
    expect((await reserveRequest(store, c, "a", NOW)).ok).toBe(true);
    expect(await reserveRequest(store, c, "b", new Date("2026-12-10T03:00:00Z"))).toEqual({ ok: false, reason: "total" });
  });

  it("a limit of 0 blocks all live AI", async () => {
    expect(await reserveRequest(new MemoryStore(), cfg({ AI_LIMIT_TOTAL: "0" }), "a", NOW)).toEqual({ ok: false, reason: "total" });
  });
});

describe("monitoring", () => {
  it("reports requests, tokens, cost and remaining allowance by function; practice is free", async () => {
    const store = new MemoryStore();
    const c = cfg();
    await reserveRequest(store, c, "a", NOW);
    await recordUsage(store, "coach", { inputTokens: 4000, outputTokens: 1000 });
    await reserveRequest(store, c, "a", NOW);
    await recordUsage(store, "express", { inputTokens: 500, outputTokens: 100, error: true });
    await recordPractice(store, "coach");
    const s = await usageSummary(store, c, ["coach", "express"], NOW);
    expect(s.used).toEqual({ today: 2, total: 2 });
    expect(s.remaining).toEqual({ today: 298, total: 1998 });
    expect(s.byFeature.coach).toMatchObject({ requests: 1, inputTokens: 4000, outputTokens: 1000, practice: 1, errors: 0 });
    expect(s.byFeature.express).toMatchObject({ requests: 1, errors: 1 });
    expect(s.tokens).toEqual({ input: 4500, output: 1100 });
    expect(s.estimatedCostUSD).toBeCloseTo((4500 * 0.1 + 1100 * 0.5) / 1e6, 10);
    expect(s.storage).toBe("memory");
  });
});

describe("stores", () => {
  it("memory counters expire", async () => {
    let t = 0;
    const store = new MemoryStore(() => t);
    await store.incr("k", 1, 10);
    t = 9_000;
    expect(await store.get("k")).toBe(1);
    t = 10_000;
    expect(await store.get("k")).toBe(0);
  });

  it("Redis REST store sends atomic Redis commands and reads results", async () => {
    const calls: unknown[] = [];
    const fakeFetch = vi.fn(async (_url: string, init: RequestInit) => {
      const cmds = JSON.parse(String(init.body)) as unknown[][];
      calls.push(cmds);
      const results = cmds.map((c) => (c[0] === "HGETALL" ? ["coach.requests", "3", "coach.input", "10"] : c[0] === "EXPIRE" ? 1 : 7));
      return new Response(JSON.stringify(results.map((result) => ({ result }))));
    });
    const store = new RedisRestStore("https://example.upstash.io/", "token", "survey-presentation-studio:", fakeFetch as unknown as typeof fetch);
    expect(await store.incr("k", 1, 60)).toBe(7);
    expect(await store.hgetall("h")).toEqual({ "coach.requests": 3, "coach.input": 10 });
    expect(calls[0]).toEqual([["INCRBY", "survey-presentation-studio:k", 1], ["EXPIRE", "survey-presentation-studio:k", 60, "NX"]]);
    expect(fakeFetch.mock.calls[0][0]).toBe("https://example.upstash.io/pipeline");
    expect((fakeFetch.mock.calls[0][1] as RequestInit).headers).toMatchObject({ Authorization: "Bearer token" });
  });

  it("Redis errors are reported (so live AI fails closed)", async () => {
    const store = new RedisRestStore("https://x", "t", "survey-presentation-studio:", (async () => new Response("no", { status: 500 })) as unknown as typeof fetch);
    await expect(store.incr("k")).rejects.toThrow(/Usage store error/);
  });

  it("uses Redis when Upstash or Vercel KV variables are set, memory otherwise", () => {
    expect(usageStoreFor({ UPSTASH_REDIS_REST_URL: "https://x", UPSTASH_REDIS_REST_TOKEN: "t" }).kind).toBe("redis");
    expect(usageStoreFor({ KV_REST_API_URL: "https://x", KV_REST_API_TOKEN: "t" }).kind).toBe("redis");
    expect(usageStoreFor({}).kind).toBe("memory");
  });
});
