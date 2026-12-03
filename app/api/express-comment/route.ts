import { NextRequest, NextResponse } from "next/server";
import OpenAI from "openai";
import { createOpenAIClient, guardAiRequest } from "@/lib/ai-guard";
import { isExpressRequest, runExpress } from "@/lib/presentation-builder/express";
import type { ChatClient } from "@/lib/presentation-coach/service";

/**
 * "Help Me Express This in English" — called only when the student presses the button.
 * Without OPENAI_API_KEY (or with AI_MOCK=1) the free practice version answers.
 */
export async function POST(request: NextRequest) {
  const refused = guardAiRequest(request, 50_000);
  if (refused) return refused;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid request." }, { status: 400 });
  }
  if (!isExpressRequest(body)) {
    return NextResponse.json({ error: "Please write a comment first (up to 1,000 characters)." }, { status: 400 });
  }

  try {
    const result = await runExpress(body, {
      env: process.env,
      createClient: () => createOpenAIClient() as unknown as ChatClient,
    });
    return NextResponse.json(result);
  } catch (error) {
    console.error("Express comment error:", error);
    if (error instanceof OpenAI.APIError) {
      return NextResponse.json({ error: `AI service error: ${error.message}` }, { status: error.status ?? 500 });
    }
    return NextResponse.json({ error: "Could not get a suggestion. Please try again." }, { status: 500 });
  }
}
