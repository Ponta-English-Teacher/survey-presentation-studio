import { NextRequest } from "next/server";
import { protectAiRoute } from "@/lib/ai-protection";
import { buildExpressPrompt, EXPRESS_SYSTEM_PROMPT, isExpressRequest, runExpress, type ExpressRequest } from "@/lib/presentation-builder/express";

/**
 * "Help Me Express This in English". Called only when the student presses the button.
 * Protected by lib/ai-protection (access code, limits, kill switch).
 */
export async function POST(request: NextRequest) {
  return protectAiRoute<ExpressRequest, unknown>(request, {
    feature: "express",
    maxBodyBytes: 50_000,
    parse: (body) => (isExpressRequest(body) ? body : null),
    invalidMessage: "Please write a comment first (up to 1,000 characters).",
    promptChars: (req) => EXPRESS_SYSTEM_PROMPT.length + buildExpressPrompt(req).length,
    run: (req, ctx) => runExpress(req, { ...ctx, env: ctx.mode === "mock" ? { ...ctx.env, AI_MOCK: "1" } : ctx.env }),
  });
}
