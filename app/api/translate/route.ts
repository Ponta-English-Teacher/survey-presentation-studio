import { NextRequest } from "next/server";
import { protectAiRoute } from "@/lib/ai-protection";
import { buildTranslatePrompt, isTranslateRequest, runTranslate, TRANSLATE_SYSTEM_PROMPT, type TranslateRequest } from "@/lib/studio/translate";

export const maxDuration = 300;

/**
 * Presentation Studio: Japanese slides, graph labels, narration and furigana
 * in one request. Called only when the student presses the button. Protected
 * by lib/ai-protection (access code, limits, kill switch).
 */
export async function POST(request: NextRequest) {
  return protectAiRoute<TranslateRequest, unknown>(request, {
    feature: "translate",
    maxBodyBytes: 300_000,
    parse: (body) => (isTranslateRequest(body) ? body : null),
    invalidMessage: "The presentation could not be read. Please try again.",
    promptChars: (req) => TRANSLATE_SYSTEM_PROMPT.length + buildTranslatePrompt(req).length,
    run: (req, ctx) => runTranslate(req, ctx),
  });
}
