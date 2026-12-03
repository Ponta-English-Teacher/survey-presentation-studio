import { describe, expect, it, vi } from "vitest";
import { protectAiRoute, type AiRunContext } from "../../lib/ai-protection";
import type { ChatClient } from "../../lib/presentation-coach/service";
import { createSessionToken, SESSION_COOKIE } from "../../lib/security/session";
import { keys } from "../../lib/usage/limits";
import { MemoryStore, type UsageStore } from "../../lib/usage/store";

const SECRET = "s".repeat(40);
const LIVE = { OPENAI_API_KEY: "sk-test-not-real", CLASSROOM_ACCESS_CODE: "blue-sky", SESSION_SECRET: SECRET, ALLOW_IN_MEMORY_USAGE: "1" };

function cookie(env: Record<string, string>, role: "student" | "teacher" = "student") {
  return `${SESSION_COOKIE}=${encodeURIComponent(createSessionToken(role, env)!.token)}`;
}

function req(body: unknown = { text: "hello" }, headers: Record<string, string> = {}) {
  return new Request("http://localhost/api/x", { method: "POST", headers: { "content-type": "application/json", ...headers }, body: JSON.stringify(body) });
}

function fakeClient() {
  const create = vi.fn(async () => ({ choices: [{ message: { content: "{}" } }], usage: { prompt_tokens: 1200, completion_tokens: 300 } }));
  return { client: { chat: { completions: { create } } } as ChatClient, create };
}

/** A tiny AI feature for testing the gate: echoes the text, calling the AI in live mode. */
function call(env: Record<string, string>, store: UsageStore, request: Request, client = fakeClient(), promptChars = 100) {
  const seen: AiRunContext[] = [];
  const createClient = vi.fn(() => client.client);
  const res = protectAiRoute<{ text: string }, unknown>(request, {
    feature: "express",
    maxBodyBytes: 1000,
    parse: (b) => (typeof (b as { text?: unknown }).text === "string" ? (b as { text: string }) : null),
    invalidMessage: "Invalid.",
    promptChars: () => promptChars,
    run: async (input, ctx) => {
      seen.push(ctx);
      if (ctx.mode === "ai") await ctx.createClient().chat.completions.create({ model: ctx.model, max_completion_tokens: ctx.maxOutputTokens });
      return { echo: input.text, mode: ctx.mode };
    },
    env,
    store,
    createClient,
  });
  return { res, seen, createClient, create: client.create };
}

describe("kill switch and size", () => {
  it("AI_DISABLED refuses every AI request, in practice and live mode", async () => {
    for (const env of [{ AI_DISABLED: "1" }, { ...LIVE, AI_DISABLED: "true" }]) {
      const { res, createClient } = call(env, new MemoryStore(), req({ text: "x" }, { cookie: cookie(LIVE) }));
      expect((await res).status).toBe(503);
      expect(createClient).not.toHaveBeenCalled();
    }
  });
  it("refuses oversized requests before anything else", async () => {
    const { res } = call({}, new MemoryStore(), req({ text: "x" }, { "content-length": "5000" }));
    expect((await res).status).toBe(413);
  });
});

describe("practice mode", () => {
  it("is free: never creates an AI client and uses no allowance", async () => {
    const store = new MemoryStore();
    const { res, createClient } = call({}, store, req());
    const r = await res;
    expect(r.status).toBe(200);
    expect(await r.json()).toEqual({ echo: "hello", mode: "mock" });
    expect(createClient).not.toHaveBeenCalled();
    expect(await store.get(keys.total)).toBe(0);
    expect((await store.hgetall(keys.stats))["express.practice"]).toBe(1);
  });
  it("still requires the access code when one is set", async () => {
    const env = { CLASSROOM_ACCESS_CODE: "blue-sky", SESSION_SECRET: SECRET };
    expect((await call(env, new MemoryStore(), req()).res).status).toBe(401);
    expect((await call(env, new MemoryStore(), req({ text: "x" }, { cookie: cookie(env) })).res).status).toBe(200);
  });
});

describe("live AI is refused unless set up safely", () => {
  it.each([
    ["no access code", { ...LIVE, CLASSROOM_ACCESS_CODE: "" }],
    ["no session secret", { ...LIVE, SESSION_SECRET: "" }],
    ["short session secret", { ...LIVE, SESSION_SECRET: "short" }],
    ["no shared usage store", { ...LIVE, ALLOW_IN_MEMORY_USAGE: "" }],
  ])("%s → 503, no AI client", async (_name, env) => {
    const { res, createClient } = call(env as Record<string, string>, new MemoryStore(), req({ text: "x" }, { cookie: cookie(LIVE) }));
    const r = await res;
    expect(r.status).toBe(503);
    expect((await r.json()).code).toBe("not_configured");
    expect(createClient).not.toHaveBeenCalled();
  });
});

describe("classroom access", () => {
  it("requires a valid signed session", async () => {
    for (const headers of [{} as Record<string, string>, { cookie: `${SESSION_COOKIE}=forged.token` }, { cookie: cookie({ SESSION_SECRET: "o".repeat(40) }) }]) {
      const { res, createClient } = call(LIVE, new MemoryStore(), req({ text: "x" }, headers));
      const r = await res;
      expect(r.status).toBe(401);
      expect((await r.json()).code).toBe("access_required");
      expect(createClient).not.toHaveBeenCalled();
    }
  });
});

describe("live AI with limits (fake client, no network)", () => {
  it("calls the AI once, with the configured model and output cap, and records tokens", async () => {
    const store = new MemoryStore();
    const env = { ...LIVE, OPENAI_MODEL: "gpt-4o-mini" };
    const { res, create } = call(env, store, req({ text: "x" }, { cookie: cookie(env) }));
    expect((await res).status).toBe(200);
    expect(create).toHaveBeenCalledTimes(1);
    expect(create.mock.calls[0]).toEqual([{ model: "gpt-4o-mini", max_completion_tokens: 400 }]);
    expect(await store.get(keys.total)).toBe(1);
    expect(await store.hgetall(keys.stats)).toMatchObject({ "express.requests": 1, "express.input": 1200, "express.output": 300 });
  });

  it("stops at the per-session daily limit without calling the AI", async () => {
    const store = new MemoryStore();
    const env = { ...LIVE, AI_LIMIT_SESSION_PER_DAY: "2" };
    const c = cookie(env);
    for (let i = 0; i < 2; i++) expect((await call(env, store, req({ text: "x" }, { cookie: c })).res).status).toBe(200);
    const third = call(env, store, req({ text: "x" }, { cookie: c }));
    const r = await third.res;
    expect(r.status).toBe(429);
    expect(await r.json()).toMatchObject({ code: "limit", reason: "session_day" });
    expect(third.createClient).not.toHaveBeenCalled();
  });

  it("stops at the app-wide limits, whichever student asks", async () => {
    const store = new MemoryStore();
    const env = { ...LIVE, AI_LIMIT_GLOBAL_PER_DAY: "1" };
    expect((await call(env, store, req({ text: "x" }, { cookie: cookie(env) })).res).status).toBe(200);
    const r = await call(env, store, req({ text: "x" }, { cookie: cookie(env) })).res;
    expect(r.status).toBe(429);
    expect((await r.json()).reason).toBe("global_day");
  });

  it("refuses prompts over the input-token limit before counting or calling", async () => {
    const store = new MemoryStore();
    const env = { ...LIVE, AI_MAX_INPUT_TOKENS: "100" };
    const { res, createClient } = call(env, store, req({ text: "x" }, { cookie: cookie(env) }), fakeClient(), 10_000);
    expect((await res).status).toBe(413);
    expect(createClient).not.toHaveBeenCalled();
    expect(await store.get(keys.total)).toBe(0);
  });

  it("a failed AI call still counts (safe for cost) and is recorded as an error", async () => {
    const store = new MemoryStore();
    const failing = { client: { chat: { completions: { create: vi.fn(async () => { throw new Error("boom"); }) } } } as unknown as ChatClient, create: vi.fn() };
    const r = await call(LIVE, store, req({ text: "x" }, { cookie: cookie(LIVE) }), failing as never).res;
    expect(r.status).toBe(500);
    expect(await store.get(keys.total)).toBe(1);
    expect((await store.hgetall(keys.stats))["express.errors"]).toBe(1);
  });

  it("fails closed when the usage store is unavailable", async () => {
    const broken: UsageStore = {
      kind: "redis",
      incr: async () => { throw new Error("down"); },
      get: async () => 0,
      hincr: async () => undefined,
      hgetall: async () => ({}),
    };
    const { res, createClient } = call({ ...LIVE, ALLOW_IN_MEMORY_USAGE: "" }, broken, req({ text: "x" }, { cookie: cookie(LIVE) }));
    expect((await res).status).toBe(503);
    expect(createClient).not.toHaveBeenCalled();
  });
});
