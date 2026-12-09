import { NextRequest } from "next/server";
import { protectAiRoute } from "@/lib/ai-protection";
import { buildLevelPrompt, isLevelRequest, LEVEL_SYSTEM_PROMPT, runLevel, type LevelRequest } from "@/lib/studio/level";

export const maxDuration = 120;

/**
 * Presentation Studio: rewrites every slide's narration at the chosen English
 * level (A2–C1) in one request. Called only when the student presses the
 * button. Protected by lib/ai-protection (access code, limits, kill switch).
 */
export async function POST(request: NextRequest) {
  return protectAiRoute<LevelRequest, unknown>(request, {
    feature: "level",
    maxBodyBytes: 300_000,
    parse: (body) => (isLevelRequest(body) ? body : null),
    invalidMessage: "The presentation could not be read. Please try again.",
    promptChars: (req) => LEVEL_SYSTEM_PROMPT.length + buildLevelPrompt(req).length,
    run: (req, ctx) => runLevel(req, ctx),
  });
}
