/**
 * Runs the coach: mock mode for development (no key, no cost), or the AI.
 */
import { isReasoningModel } from "../advice/service";
import { normalizeAdvice } from "./advice";
import { mockCoachResponse } from "./mock";
import { buildCoachPrompt, COACH_RESPONSE_SCHEMA, COACH_SYSTEM_PROMPT } from "./prompt";
import type { CoachAdvice, CoachRequest, RawCoachResponse } from "./types";

export type Env = Record<string, string | undefined>;

/**
 * Mock mode is used whenever no API key is configured, or when AI_MOCK=1.
 * Without a key no paid call can ever be made.
 */
export function isMockMode(env: Env): boolean {
  return !env.OPENAI_API_KEY || env.AI_MOCK === "1" || env.AI_MOCK === "true";
}

/** Minimal slice of the OpenAI client used here (so tests can pass a fake). */
export interface ChatClient {
  chat: {
    completions: {
      create(args: unknown): Promise<{
        choices: { message: { content: string | null } }[];
        usage?: { prompt_tokens?: number; completion_tokens?: number } | null;
      }>;
    };
  };
}

/** Model from OPENAI_MODEL (default gpt-6-luna). */
export function modelFor(env: Env): string {
  return env.OPENAI_MODEL || "gpt-6-luna";
}

export const COACH_MAX_OUTPUT_TOKENS = 3000;

/**
 * For short answers with a small output limit: reasoning models take no
 * temperature, and reasoning is switched off so it cannot use up the limit.
 */
export const shortAnswerParams = (model: string, temperature: number) =>
  isReasoningModel(model) ? { reasoning_effort: "none" } : { temperature };

export interface RunOptions {
  env: Env;
  createClient: () => ChatClient;
  model?: string;
  maxOutputTokens?: number;
}

export async function runCoach(req: CoachRequest, opts: RunOptions & { now?: Date }): Promise<CoachAdvice> {
  const fallback = mockCoachResponse(req);
  if (isMockMode(opts.env)) {
    return normalizeAdvice(fallback, req, { source: "mock", now: opts.now });
  }
  const client = opts.createClient();
  const response = await client.chat.completions.create({
    model: opts.model ?? modelFor(opts.env),
    ...shortAnswerParams(opts.model ?? modelFor(opts.env), 0.4),
    max_completion_tokens: opts.maxOutputTokens ?? COACH_MAX_OUTPUT_TOKENS,
    messages: [
      { role: "system", content: COACH_SYSTEM_PROMPT },
      { role: "user", content: buildCoachPrompt(req) },
    ],
    response_format: {
      type: "json_schema",
      json_schema: { name: "presentation_coach", strict: true, schema: COACH_RESPONSE_SCHEMA },
    },
  });
  const content = response.choices[0]?.message.content;
  if (!content) throw new Error("No response from AI.");
  const raw = JSON.parse(content) as RawCoachResponse;
  return normalizeAdvice(raw, req, { source: "ai", fallback, now: opts.now });
}

/** Basic shape check for requests arriving at the API. */
export function isCoachRequest(body: unknown): body is CoachRequest {
  const b = body as CoachRequest;
  return (
    !!b &&
    typeof b === "object" &&
    !!b.context &&
    typeof b.respondents === "number" &&
    Array.isArray(b.questions) &&
    Array.isArray(b.findings) &&
    typeof b.fingerprint === "string"
  );
}
