/**
 * One gate for every AI route. In order:
 *   1. Kill switch (AI_DISABLED=1).
 *   2. Request size.
 *   3. Live AI only runs when it is set up safely: access code, session
 *      secret and a shared usage store must all be configured.
 *   4. Classroom access: a valid signed session cookie (when an access code is set).
 *   5. Input size in tokens (estimated) — refused before any cost.
 *   6. Usage limits (per session per day, app per day, project total).
 *   7. The AI call itself: no retries, capped output tokens, configurable
 *      model; tokens are recorded for the teacher.
 * Practice mode (no key, or AI_MOCK=1) skips 5–7 and costs nothing.
 */
import { NextRequest, NextResponse } from "next/server";
import OpenAI from "openai";
import { createOpenAIClient } from "./ai-guard";
import type { ChatClient } from "./presentation-coach/service";
import { isMockMode } from "./presentation-coach/service";
import { sessionFromCookieHeader, sessionSecret, type SessionClaims } from "./security/session";
import { estimateTokens, LIMIT_MESSAGES, recordPractice, recordUsage, reserveRequest, usageConfig } from "./usage/limits";
import { usageStoreFor, type Env, type UsageStore } from "./usage/store";

export type AiFeature = "advice" | "narration" | "level" | "express" | "translate";

export const AI_FEATURES: Record<AiFeature, { label: string; maxOutputTokens: number }> = {
  // Generous on purpose (a reasoning model also spends output tokens on thinking):
  // one complete answer is better than several partial ones.
  advice: { label: "AI Presentation Advice", maxOutputTokens: 24000 },
  narration: { label: "Develop Your Narration", maxOutputTokens: 8000 },
  level: { label: "Presentation Studio: narration level", maxOutputTokens: 16000 },
  express: { label: "Help Me Say It in English", maxOutputTokens: 600 },
  translate: { label: "Presentation Studio: Japanese and furigana", maxOutputTokens: 24000 },
};

export interface AiRunContext {
  mode: "mock" | "ai";
  env: Env;
  model: string;
  maxOutputTokens: number;
  createClient: () => ChatClient;
}

export interface ProtectOptions<I, O> {
  feature: AiFeature;
  maxBodyBytes: number;
  parse: (body: unknown) => I | null;
  invalidMessage: string;
  /** Characters of everything sent to the AI (system + user prompt), for the input-token limit. */
  promptChars: (input: I) => number;
  run: (input: I, ctx: AiRunContext) => Promise<O>;
  /** For tests. */
  env?: Env;
  store?: UsageStore;
  createClient?: () => ChatClient;
}

const json = (body: unknown, status = 200) => NextResponse.json(body, { status });

/**
 * The whole-survey advice needs real reasoning across many questions, so it uses a
 * stronger model by default (OPENAI_ADVICE_MODEL overrides it). Short English help
 * keeps the general model (OPENAI_MODEL).
 */
export const DEFAULT_ADVICE_MODEL = "gpt-6.2-sol";

export function featureModel(feature: AiFeature, env: Env, general: string): string {
  // Narration feedback judges ideas against the data, so it uses the same stronger model.
  // Translation must keep every finding exactly, so it uses it too.
  return feature === "advice" || feature === "narration" || feature === "level" || feature === "translate" ? env.OPENAI_ADVICE_MODEL || DEFAULT_ADVICE_MODEL : general;
}

export function aiDisabled(env: Env): boolean {
  return env.AI_DISABLED === "1" || env.AI_DISABLED === "true";
}

/** Why live AI may not run yet (missing safety configuration), or null when it may. */
export function liveSetupProblem(env: Env, store: UsageStore): string | null {
  if (!env.CLASSROOM_ACCESS_CODE) return "CLASSROOM_ACCESS_CODE is not set";
  if (!sessionSecret(env)) return "SESSION_SECRET is missing or shorter than 32 characters";
  if (store.kind !== "redis" && env.ALLOW_IN_MEMORY_USAGE !== "1") return "no shared usage store (Upstash Redis) is configured";
  return null;
}

/** The session for an AI request, or a response refusing it. */
export function requireAccess(request: Request, env: Env): { session: SessionClaims | null } | { response: NextResponse } {
  if (!env.CLASSROOM_ACCESS_CODE) return { session: null }; // practice-only setup without a code
  const session = sessionFromCookieHeader(request.headers.get("cookie"), env);
  if (!session) {
    return { response: json({ error: "Please enter your class access code to use the AI.", code: "access_required" }, 401) };
  }
  return { session };
}

export async function protectAiRoute<I, O>(request: NextRequest | Request, o: ProtectOptions<I, O>): Promise<NextResponse> {
  const env = o.env ?? process.env;
  const store = o.store ?? usageStoreFor(env);
  const live = !isMockMode(env);

  if (aiDisabled(env)) return json({ error: "AI features are temporarily turned off.", code: "disabled" }, 503);

  const length = Number(request.headers.get("content-length"));
  if (Number.isFinite(length) && length > o.maxBodyBytes) return json({ error: "Request is too large." }, 413);

  if (live) {
    const problem = liveSetupProblem(env, store);
    if (problem) {
      console.error(`AI refused: ${problem}.`);
      return json({ error: "The AI is not set up yet. Please ask your teacher.", code: "not_configured" }, 503);
    }
  }

  const access = requireAccess(request, env);
  if ("response" in access) return access.response;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return json({ error: "Invalid request." }, 400);
  }
  const input = o.parse(body);
  if (input === null) return json({ error: o.invalidMessage }, 400);

  const cfg = usageConfig(env);
  const ctxBase = { env, model: featureModel(o.feature, env, cfg.model), maxOutputTokens: AI_FEATURES[o.feature].maxOutputTokens };

  // ── Practice mode: free, deterministic, never calls the AI.
  if (!live) {
    const result = await o.run(input, {
      ...ctxBase,
      mode: "mock",
      createClient: () => {
        throw new Error("Practice mode never creates an AI client.");
      },
    });
    await recordPractice(store, o.feature).catch(() => undefined);
    return json(result);
  }

  // ── Live AI.
  if (estimateTokens(o.promptChars(input)) > cfg.maxInputTokens) {
    return json({ error: "This request is too large for the AI. Try selecting fewer results.", code: "too_large" }, 413);
  }

  try {
    const reserved = await reserveRequest(store, cfg, access.session!.sid);
    if (!reserved.ok) return json({ error: LIMIT_MESSAGES[reserved.reason], code: "limit", reason: reserved.reason }, 429);
  } catch (e) {
    console.error("Usage store unavailable:", e);
    return json({ error: "The AI is unavailable right now. Please try again later.", code: "store_unavailable" }, 503);
  }

  const used = { input: 0, output: 0 };
  const makeClient = o.createClient ?? (() => createOpenAIClient() as unknown as ChatClient);
  const metered = (): ChatClient => {
    const real = makeClient();
    return {
      chat: {
        completions: {
          create: async (args) => {
            const r = await real.chat.completions.create(args);
            used.input += r.usage?.prompt_tokens ?? 0;
            used.output += r.usage?.completion_tokens ?? 0;
            return r;
          },
        },
      },
    };
  };

  try {
    const result = await o.run(input, { ...ctxBase, mode: "ai", createClient: metered });
    await recordUsage(store, o.feature, { inputTokens: used.input, outputTokens: used.output }).catch(() => undefined);
    return json(result);
  } catch (error) {
    await recordUsage(store, o.feature, { inputTokens: used.input, outputTokens: used.output, error: true }).catch(() => undefined);
    console.error(`AI error (${o.feature}):`, error);
    if (error instanceof OpenAI.APIError) return json({ error: `AI service error: ${error.message}` }, error.status ?? 502);
    return json({ error: "The AI could not answer. Please try again." }, 500);
  }
}
