/**
 * Runs AI Presentation Advice: one request about the whole survey.
 */
import type { AiRunContext } from "../ai-protection";
import { mockAdvice } from "./mock";
import { ADVICE_SCHEMA, ADVICE_SYSTEM_PROMPT, buildAdvicePrompt } from "./prompt";
import type { AdviceRequest, AdviceResult, RawAdvice } from "./types";
import { validateAdvice } from "./validate";

/** Reasoning models (o-series, gpt-5 and gpt-6 families) take reasoning_effort instead of temperature. */
export function isReasoningModel(model: string): boolean {
  return /^(o\d|gpt-[56])/i.test(model);
}

export function isAdviceRequest(body: unknown): body is AdviceRequest {
  const b = body as AdviceRequest;
  return !!b && typeof b === "object" && !!b.context && typeof b.respondents === "number" && Array.isArray(b.questions) && Array.isArray(b.comparisons) && typeof b.fingerprint === "string";
}

export async function runAdvice(req: AdviceRequest, ctx: AiRunContext & { now?: Date }): Promise<AdviceResult> {
  if (ctx.mode === "mock") return validateAdvice(mockAdvice(req), req, { source: "mock", model: "practice", now: ctx.now });
  const model = ctx.model;
  const client = ctx.createClient();
  const response = await client.chat.completions.create({
    model,
    messages: [
      { role: "system", content: ADVICE_SYSTEM_PROMPT },
      { role: "user", content: buildAdvicePrompt(req) },
    ],
    response_format: { type: "json_schema", json_schema: { name: "presentation_advice", strict: true, schema: ADVICE_SCHEMA } },
    max_completion_tokens: ctx.maxOutputTokens,
    ...(isReasoningModel(model) ? { reasoning_effort: "medium" } : { temperature: 0.5 }),
  });
  const choice = response.choices[0] as { message: { content: string | null }; finish_reason?: string };
  if (!choice?.message.content) throw new Error("No response from AI.");
  if (choice.finish_reason === "length") throw new Error("The AI answer was cut off (output limit reached).");
  const raw = JSON.parse(choice.message.content) as RawAdvice;
  return validateAdvice(raw, req, {
    source: "ai",
    model,
    now: ctx.now,
    usage: { inputTokens: response.usage?.prompt_tokens ?? 0, outputTokens: response.usage?.completion_tokens ?? 0 },
  });
}
