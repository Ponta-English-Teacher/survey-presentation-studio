import { NextRequest } from "next/server";
import { protectAiRoute } from "@/lib/ai-protection";
import { ADVICE_SYSTEM_PROMPT, buildAdvicePrompt } from "@/lib/advice/prompt";
import { isAdviceRequest, runAdvice } from "@/lib/advice/service";
import type { AdviceRequest } from "@/lib/advice/types";

/** A thorough answer about a whole survey can take a while. */
export const maxDuration = 300;

/**
 * AI Presentation Advice: one request about the whole survey (all questions
 * plus the comparisons the app calculated). Called only when the student
 * presses the button. Protected by lib/ai-protection.
 */
export async function POST(request: NextRequest) {
  return protectAiRoute<AdviceRequest, unknown>(request, {
    feature: "advice",
    maxBodyBytes: 2_000_000,
    parse: (body) => (isAdviceRequest(body) ? body : null),
    invalidMessage: "Invalid request.",
    promptChars: (req) => ADVICE_SYSTEM_PROMPT.length + buildAdvicePrompt(req).length,
    run: (req, ctx) => runAdvice(req, ctx),
  });
}
