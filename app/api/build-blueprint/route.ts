import { NextRequest, NextResponse } from "next/server";
import OpenAI from "openai";
import { guardAiRequest, lazyOpenAIClient, legacyAiDisabled } from "@/lib/ai-guard";
import type { ResearchContext } from "@/lib/research-context";
import { formatContextForPrompt } from "@/lib/research-context";
import type { SlideDraft, SlideBlueprint, PresentationBlueprint } from "@/lib/blueprint";

const client = lazyOpenAIClient(); // created on first use, so builds work without a key

// ── Request shape ─────────────────────────────────────────────────────────────

interface BuildBlueprintRequest {
  presentationStory: string;
  hypothesis: string;
  totalRespondents: number;
  researchContext: ResearchContext;
  causeColumns: string[];
  resultColumns: string[];
  slides: SlideDraft[];
}

// ── AI output shape (narrative fields only) ───────────────────────────────────

interface AISlide {
  slideNumber: number;
  slideTitle: string;
  slideQuestion: string;
  keyMessage: string;
  recommendedVisual: string;
  layoutSuggestion: string;
  designInstruction: string;
  provisionalNarration: string;
}

interface AIOutput {
  presentationTitle: string;
  overallStory: string;
  slides: AISlide[];
}

// ── JSON schema ───────────────────────────────────────────────────────────────

const RESPONSE_SCHEMA = {
  type: "object",
  properties: {
    presentationTitle: { type: "string" },
    overallStory: { type: "string" },
    slides: {
      type: "array",
      items: {
        type: "object",
        properties: {
          slideNumber: { type: "integer" },
          slideTitle: { type: "string" },
          slideQuestion: { type: "string" },
          keyMessage: { type: "string" },
          recommendedVisual: { type: "string" },
          layoutSuggestion: { type: "string" },
          designInstruction: { type: "string" },
          provisionalNarration: { type: "string" },
        },
        required: [
          "slideNumber",
          "slideTitle",
          "slideQuestion",
          "keyMessage",
          "recommendedVisual",
          "layoutSuggestion",
          "designInstruction",
          "provisionalNarration",
        ],
        additionalProperties: false,
      },
    },
  },
  required: ["presentationTitle", "overallStory", "slides"],
  additionalProperties: false,
} as const;

// ── System prompt ─────────────────────────────────────────────────────────────

const SYSTEM_PROMPT = `You are an experienced university research supervisor writing a presentation blueprint for a student.

Your ONLY job is to write the narrative structure. You are NOT discovering findings, NOT re-analysing data, and NOT changing any numbers.

The slide drafts have been prepared with:
- Slide type and purpose (from the research pipeline)
- Observations about what participants do/are/have (in plain English)
- Chart types and confidence levels (pre-computed)

For each slide, write:
- slideTitle: concise, student-friendly (3–8 words, no colons)
- slideQuestion: the actual question this slide answers (a real question ending in "?")
- keyMessage: one sentence that directly answers the slideQuestion
- recommendedVisual: short description of the chart or visual (e.g. "Grouped bar chart showing spending by employment status")
- layoutSuggestion: brief layout description for Gamma/Felo (e.g. "Split layout: chart fills left half, question and key message on right")
- designInstruction: one visual design note (e.g. "Use two contrasting colours for the two groups. Label bars with percentages.")
- provisionalNarration: 3–5 spoken sentences the student would actually say while presenting this slide

CRITICAL RULES:
1. provisionalNarration is DRAFT narration — write in simple, natural spoken English
2. For relationship and inconclusive slides, follow Question → Evidence → Answer in the narration
3. Use cautious language: "may suggest", "might indicate", "appears to show", "it is possible that"
4. Never use: "proves", "confirms", "clearly shows", "is caused by", "significantly"
5. For inconclusive slides, frame the null result honestly: "This is a valid finding — absence of a pattern is worth reporting"
6. The student is presenting to university classmates in a 6–8 minute presentation
7. provisionalNarration should sound like a student speaking — not a formal academic paper
8. For structural slides (title, participants, conclusion, limitations), slideQuestion may be a soft framing question`;

// ── Prompt builder ────────────────────────────────────────────────────────────

function buildPrompt(req: BuildBlueprintRequest): string {
  const lines: string[] = [];

  if (req.researchContext) {
    lines.push(formatContextForPrompt(req.researchContext));
    lines.push("");
    lines.push("---");
    lines.push("");
  }

  lines.push("=== PRESENTATION OVERVIEW ===");
  lines.push(`Respondents: ${req.totalRespondents} students`);
  lines.push(`Presentation story: ${req.presentationStory}`);
  lines.push(`Total slides: ${req.slides.length}`);
  lines.push("");

  lines.push("=== SLIDE DRAFTS ===");
  lines.push(
    "For each slide, write the 8 fields listed in the output schema. " +
    "The chartReadyData and slidePurpose are pre-filled — do not change them."
  );
  lines.push("");

  for (const slide of req.slides) {
    const typeLabel = slide.slideType.replace(/_/g, " ").toUpperCase();
    lines.push(`[Slide ${slide.slideNumber} — ${typeLabel}]`);
    lines.push(`Purpose: ${slide.slidePurpose}`);
    lines.push(`Observation: ${slide.observation}`);

    if (
      slide.suggestedChart &&
      slide.suggestedChart !== "None — title slide" &&
      slide.suggestedChart !== "None — text slide"
    ) {
      lines.push(`Chart type: ${slide.suggestedChart}`);
    }

    if (slide.confidence) {
      lines.push(`Data confidence: ${slide.confidence}`);
    }

    if (slide.suggestedDiscussion) {
      lines.push(`Discussion guidance: ${slide.suggestedDiscussion}`);
    }

    lines.push("");
  }

  lines.push("=== YOUR TASK ===");
  lines.push("Write all 8 narrative fields for every slide.");
  lines.push(
    "Focus on clarity and flow — the student should be able to read provisionalNarration " +
    "aloud during rehearsal."
  );

  return lines.join("\n");
}

// ── Merge helper ──────────────────────────────────────────────────────────────

function mergeDraftsWithAI(
  drafts: SlideDraft[],
  ai: AIOutput
): PresentationBlueprint {
  const aiMap = new Map(ai.slides.map((s) => [s.slideNumber, s]));

  const slides: SlideBlueprint[] = drafts.map((draft) => {
    const a = aiMap.get(draft.slideNumber);
    return {
      slideNumber: draft.slideNumber,
      slideType: draft.slideType,
      slidePurpose: draft.slidePurpose,
      slideQuestion: a?.slideQuestion ?? "",
      slideTitle: a?.slideTitle ?? `Slide ${draft.slideNumber}`,
      keyMessage: a?.keyMessage ?? "",
      recommendedVisual: a?.recommendedVisual ?? draft.suggestedChart,
      chartReadyData: draft.chartReadyData,
      layoutSuggestion: a?.layoutSuggestion ?? "",
      designInstruction: a?.designInstruction ?? "",
      provisionalNarration: a?.provisionalNarration ?? "",
    };
  });

  return {
    presentationTitle: ai.presentationTitle,
    overallStory: ai.overallStory,
    slides,
  };
}

// ── Route handler ─────────────────────────────────────────────────────────────

// Original handler, kept for reference. It is not exported, so it can never run.
// eslint-disable-next-line @typescript-eslint/no-unused-vars
async function legacyPost(request: NextRequest) {
  const refused = guardAiRequest(request, 1000000);
  if (refused) return refused;

  if (!process.env.OPENAI_API_KEY) {
    return NextResponse.json(
      { error: "AI is not configured. Add OPENAI_API_KEY to .env.local." },
      { status: 503 }
    );
  }

  try {
    const body = (await request.json()) as BuildBlueprintRequest;

    if (!body.slides || body.slides.length === 0) {
      return NextResponse.json(
        { error: "No slides provided." },
        { status: 400 }
      );
    }

    const response = await client.chat.completions.create({
      model: "gpt-4o",
      messages: [
        { role: "system", content: SYSTEM_PROMPT },
        { role: "user", content: buildPrompt(body) },
      ],
      response_format: {
        type: "json_schema",
        json_schema: {
          name: "presentation_blueprint",
          strict: true,
          schema: RESPONSE_SCHEMA,
        },
      },
    });

    const content = response.choices[0].message.content;
    if (!content) {
      return NextResponse.json({ error: "No response from AI." }, { status: 500 });
    }

    const ai: AIOutput = JSON.parse(content);
    const blueprint = mergeDraftsWithAI(body.slides, ai);

    return NextResponse.json(blueprint);
  } catch (error) {
    console.error("Build blueprint error:", error);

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
      { error: "Failed to build blueprint. Please try again." },
      { status: 500 }
    );
  }
}

/** Retired (Phase 5): not part of the four-stage workflow, so its paid AI call is disabled. */
export async function POST() {
  return legacyAiDisabled();
}
