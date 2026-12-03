import { NextRequest } from "next/server";
import { protectAiRoute } from "@/lib/ai-protection";
import { buildCoachPrompt, COACH_SYSTEM_PROMPT } from "@/lib/presentation-coach/prompt";
import { isCoachRequest, runCoach } from "@/lib/presentation-coach/service";
import type { CoachRequest } from "@/lib/presentation-coach/types";

/**
 * AI Presentation Coach. Called only when the student presses the button.
 * Protected by lib/ai-protection (access code, limits, kill switch).
 * Practice mode (no OPENAI_API_KEY, or AI_MOCK=1) answers for free.
 */
export async function POST(request: NextRequest) {
  return protectAiRoute<CoachRequest, unknown>(request, {
    feature: "coach",
    maxBodyBytes: 1_000_000,
    parse: (body) => (isCoachRequest(body) ? body : null),
    invalidMessage: "Invalid request.",
    promptChars: (req) => COACH_SYSTEM_PROMPT.length + buildCoachPrompt(req).length,
    run: (req, ctx) => runCoach(req, { ...ctx, env: ctx.mode === "mock" ? { ...ctx.env, AI_MOCK: "1" } : ctx.env }),
  });
}
