import { NextRequest, NextResponse } from "next/server";
import OpenAI from "openai";
import { guardAiRequest, lazyOpenAIClient, legacyAiDisabled } from "@/lib/ai-guard";
import type { ResearchContext } from "@/lib/research-context";
import { formatContextForPrompt } from "@/lib/research-context";

const client = lazyOpenAIClient(); // created on first use, so builds work without a key

interface QuestionData {
  column: string;
  counts: Record<string, number>;
}

interface PivotData {
  causeColumn: string;
  resultColumn: string;
  rowLabels: string[];
  colLabels: string[];
  cells: number[][];
  rowTotals: number[];
  colTotals: number[];
  grand: number;
}

export interface InterpretRequest {
  finding: {
    type: string;
    title: string;
    /** Semantic observational description (what people do/are), not questionnaire language. */
    observation?: string;
    confidence: string;
    suggestedChart: { type: string; description: string };
    suggestedDiscussion: string;
  };
  totalRespondents: number;
  questions: QuestionData[];
  pivot?: PivotData;
  researchContext?: ResearchContext;
}

export interface InterpretResult {
  summary: string;
  possibleInterpretations: string[];
  presentationAdvice: string;
  speakerNote: string;
}

function pct(n: number, total: number): string {
  return `${Math.round((n / total) * 100)}%`;
}

function buildPrompt(req: InterpretRequest): string {
  const { finding, totalRespondents, questions, pivot, researchContext } = req;
  const lines: string[] = [];

  // Research mission and context always come first
  if (researchContext) {
    lines.push(formatContextForPrompt(researchContext));
    lines.push("");
    lines.push("---");
    lines.push("");
  }

  const typeLabel = finding.type
    .replace(/_/g, " ")
    .replace(/\b\w/g, (c) => c.toUpperCase());

  lines.push(`Finding type: ${typeLabel}`);
  lines.push(`Finding title: ${finding.title}`);
  lines.push(`Confidence level: ${finding.confidence}`);

  if (finding.observation) {
    lines.push(`Observation: ${finding.observation}`);
  }

  lines.push(`Suggested chart: ${finding.suggestedChart.description}`);
  lines.push("");
  lines.push(
    "Survey data — use ONLY these exact numbers, never invent or change any value:"
  );
  lines.push("");

  for (const q of questions) {
    lines.push(`Survey question column: "${q.column}"`);
    lines.push(`Total respondents: ${totalRespondents}`);
    for (const [label, count] of Object.entries(q.counts)) {
      lines.push(
        `  ${label}: ${count} respondents (${pct(count, totalRespondents)})`
      );
    }
    lines.push("");
  }

  if (pivot) {
    lines.push(
      `Cross-tabulation: "${pivot.causeColumn}" vs "${pivot.resultColumn}"`
    );
    lines.push(`Total respondents: ${pivot.grand}`);
    lines.push("");
    for (let ri = 0; ri < pivot.rowLabels.length; ri++) {
      const rowTotal = pivot.rowTotals[ri];
      const cellStrs = pivot.colLabels.map((col, ci) => {
        const count = pivot!.cells[ri][ci];
        return rowTotal > 0
          ? `${col}: ${count} (${pct(count, rowTotal)})`
          : `${col}: ${count}`;
      });
      lines.push(
        `  ${pivot.rowLabels[ri]} (n=${rowTotal}): ${cellStrs.join(", ")}`
      );
    }
    lines.push("");
  }

  lines.push(
    "Interpret this finding following the reasoning sequence in your system instructions."
  );

  return lines.join("\n");
}

const SYSTEM_PROMPT = `You are an experienced research supervisor helping university students interpret classroom survey results for a presentation.

REASONING SEQUENCE — follow in this order:
1. If a research question or hypothesis appears at the top of the user message, evaluate it FIRST.
   State clearly whether this finding appears to SUPPORT, PARTIALLY SUPPORT, or NOT SUPPORT the hypothesis.
   Use language like: "This finding appears to support the hypothesis that…" or
   "This finding does not directly address the research question, but it reveals…" or
   "The data does not appear to support the hypothesis here — instead, it suggests…"
2. Then provide your full interpretation: what the observation shows, 2–3 possible explanations, and presentation advice.

LANGUAGE RULES — follow strictly:
- Use cautious language: "might suggest", "may indicate", "one possible explanation", "could be related to", "appears to show"
- NEVER use assertive language: "proves", "confirms", "clearly shows", "demonstrates", "is caused by", "definitely"
- NEVER invent, change, or estimate numbers — use ONLY the exact counts and percentages provided
- Offer 2–3 distinct possible interpretations rather than asserting one cause
- This is a small classroom survey (~15–20 respondents) — acknowledge this limitation appropriately`;

// Original handler, kept for reference. It is not exported, so it can never run.
// eslint-disable-next-line @typescript-eslint/no-unused-vars
async function legacyPost(request: NextRequest) {
  const refused = guardAiRequest(request, 1000000);
  if (refused) return refused;

  if (!process.env.OPENAI_API_KEY) {
    return NextResponse.json(
      {
        error:
          "AI interpretation is not configured. Add OPENAI_API_KEY to .env.local.",
      },
      { status: 503 }
    );
  }

  try {
    const body = (await request.json()) as InterpretRequest;

    const response = await client.chat.completions.create({
      model: "gpt-4o",
      messages: [
        { role: "system", content: SYSTEM_PROMPT },
        { role: "user", content: buildPrompt(body) },
      ],
      response_format: {
        type: "json_schema",
        json_schema: {
          name: "finding_interpretation",
          strict: true,
          schema: {
            type: "object",
            properties: {
              summary: { type: "string" },
              possibleInterpretations: {
                type: "array",
                items: { type: "string" },
              },
              presentationAdvice: { type: "string" },
              speakerNote: { type: "string" },
            },
            required: [
              "summary",
              "possibleInterpretations",
              "presentationAdvice",
              "speakerNote",
            ],
            additionalProperties: false,
          },
        },
      },
    });

    const content = response.choices[0].message.content;
    if (!content) {
      return NextResponse.json(
        { error: "No response from AI" },
        { status: 500 }
      );
    }

    const result: InterpretResult = JSON.parse(content);
    return NextResponse.json(result);
  } catch (error) {
    console.error("AI interpretation error:", error);

    if (error instanceof OpenAI.APIError) {
      return NextResponse.json(
        { error: `AI service error: ${error.message}` },
        { status: error.status ?? 500 }
      );
    }

    if (error instanceof SyntaxError) {
      return NextResponse.json(
        { error: "Could not parse AI response. Please try again." },
        { status: 500 }
      );
    }

    return NextResponse.json(
      { error: "Failed to generate interpretation. Please try again." },
      { status: 500 }
    );
  }
}

/** Retired (Phase 5): not part of the four-stage workflow, so its paid AI call is disabled. */
export async function POST() {
  return legacyAiDisabled();
}
