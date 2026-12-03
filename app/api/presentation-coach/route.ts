import { NextRequest, NextResponse } from "next/server";
import OpenAI from "openai";
import { createOpenAIClient, guardAiRequest } from "@/lib/ai-guard";
import { isCoachRequest, runCoach, type ChatClient } from "@/lib/presentation-coach/service";

/**
 * AI Presentation Coach. Called only when the student presses the button.
 * Without OPENAI_API_KEY (or with AI_MOCK=1) it answers with the free,
 * deterministic mock coach — no paid request is made.
 */
export async function POST(request: NextRequest) {
  const refused = guardAiRequest(request, 1_000_000);
  if (refused) return refused;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid request." }, { status: 400 });
  }
  if (!isCoachRequest(body)) {
    return NextResponse.json({ error: "Invalid request." }, { status: 400 });
  }

  try {
    const advice = await runCoach(body, {
      env: process.env,
      createClient: () => createOpenAIClient() as unknown as ChatClient,
    });
    return NextResponse.json(advice);
  } catch (error) {
    console.error("Presentation coach error:", error);
    if (error instanceof OpenAI.APIError) {
      return NextResponse.json({ error: `AI service error: ${error.message}` }, { status: error.status ?? 500 });
    }
    return NextResponse.json({ error: "The coach could not answer. Please try again." }, { status: 500 });
  }
}
