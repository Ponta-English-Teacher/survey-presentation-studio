import { NextRequest } from "next/server";
import { protectAiRoute } from "@/lib/ai-protection";
import { buildNarrationPrompt, isNarrationRequest, NARRATION_SYSTEM_PROMPT, runNarration, type NarrationRequest } from "@/lib/advice/narration";

export const maxDuration = 120;

/**
 * "Develop Your Narration": feedback, better English and a suggested narration
 * for one finding, in one request. Called only when the student presses the
 * button. Protected by lib/ai-protection (access code, limits, kill switch).
 */
export async function POST(request: NextRequest) {
  return protectAiRoute<NarrationRequest, unknown>(request, {
    feature: "narration",
    maxBodyBytes: 100_000,
    parse: (body) => (isNarrationRequest(body) ? body : null),
    invalidMessage: "Please write your idea first (up to 1,500 characters).",
    promptChars: (req) => NARRATION_SYSTEM_PROMPT.length + buildNarrationPrompt(req).length,
    run: (req, ctx) => runNarration(req, ctx),
  });
}
