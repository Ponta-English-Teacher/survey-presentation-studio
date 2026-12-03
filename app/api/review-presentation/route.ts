import { NextRequest, NextResponse } from "next/server";
import OpenAI from "openai";
import { guardAiRequest, lazyOpenAIClient, legacyAiDisabled } from "@/lib/ai-guard";
import type { ResearchContext } from "@/lib/research-context";
import { formatContextForPrompt } from "@/lib/research-context";
import type { PresentationBlueprint } from "@/lib/blueprint";
import type { SlideSnapshot, SlideReview, NarrationReview } from "@/lib/review";

const client = lazyOpenAIClient(); // created on first use, so builds work without a key

// ── Request shape ─────────────────────────────────────────────────────────────

interface ReviewRequest {
  images: string[];                       // base64 JPEG data URLs, one per PDF page, in PDF order
  blueprint: PresentationBlueprint;
  presentationStory: string;
  researchContext: ResearchContext;
}

// ── AI output shape (snapshot + review combined per slide) ────────────────────

interface AISlideOutput {
  pdfPageNumber: number;
  // Snapshot fields
  detectedTitle: string;
  visibleText: string;
  detectedChartType: string | null;
  detectedChartLabels: string[];
  visualSummary: string;
  // Review fields
  matchedBlueprintSlideNumber: number | null;
  matchConfidence: "high" | "medium" | "low" | "unmatched";
  matchReason: string;
  purposePreserved: boolean | null;
  keyMessageClear: boolean | null;
  chartAdequate: boolean | null;
  missingElements: string[];
  narrationNeedsAdjustment: boolean;
  adjustmentGuidance: string;
  fidelity: "faithful" | "partially_faithful" | "diverged" | "unmatched";
}

interface AIOutput {
  overallFidelity: "faithful" | "partially_faithful" | "diverged";
  summary: string;
  slides: AISlideOutput[];
}

// ── JSON schema ───────────────────────────────────────────────────────────────

const NULLABLE_BOOL = { anyOf: [{ type: "boolean" }, { type: "null" }] };
const NULLABLE_INT  = { anyOf: [{ type: "integer" }, { type: "null" }] };
const NULLABLE_STR  = { anyOf: [{ type: "string"  }, { type: "null" }] };

const RESPONSE_SCHEMA = {
  type: "object",
  properties: {
    overallFidelity: { type: "string", enum: ["faithful", "partially_faithful", "diverged"] },
    summary: { type: "string" },
    slides: {
      type: "array",
      items: {
        type: "object",
        properties: {
          pdfPageNumber:              { type: "integer" },
          detectedTitle:              { type: "string" },
          visibleText:                { type: "string" },
          detectedChartType:          NULLABLE_STR,
          detectedChartLabels:        { type: "array", items: { type: "string" } },
          visualSummary:              { type: "string" },
          matchedBlueprintSlideNumber: NULLABLE_INT,
          matchConfidence:            { type: "string", enum: ["high", "medium", "low", "unmatched"] },
          matchReason:                { type: "string" },
          purposePreserved:           NULLABLE_BOOL,
          keyMessageClear:            NULLABLE_BOOL,
          chartAdequate:              NULLABLE_BOOL,
          missingElements:            { type: "array", items: { type: "string" } },
          narrationNeedsAdjustment:   { type: "boolean" },
          adjustmentGuidance:         { type: "string" },
          fidelity:                   { type: "string", enum: ["faithful", "partially_faithful", "diverged", "unmatched"] },
        },
        required: [
          "pdfPageNumber", "detectedTitle", "visibleText", "detectedChartType",
          "detectedChartLabels", "visualSummary", "matchedBlueprintSlideNumber",
          "matchConfidence", "matchReason", "purposePreserved", "keyMessageClear",
          "chartAdequate", "missingElements", "narrationNeedsAdjustment",
          "adjustmentGuidance", "fidelity",
        ],
        additionalProperties: false,
      },
    },
  },
  required: ["overallFidelity", "summary", "slides"],
  additionalProperties: false,
};

// ── System prompt ─────────────────────────────────────────────────────────────

const SYSTEM_PROMPT = `You are a research supervisor reviewing a student's final presentation slides.

You have been given:
1. The student's Presentation Blueprint (what they planned)
2. The actual slides they created in Gamma or Felo (shown as images)

For EACH PDF page (shown as images, in order):

STEP 1 — EXTRACT (snapshot):
- detectedTitle: the main title text visible on the slide
- visibleText: all meaningful text you can read on the slide
- detectedChartType: the type of chart shown, or null if no chart
- detectedChartLabels: any axis labels, legend labels, or data labels you can read
- visualSummary: a 1–2 sentence description of the slide's visual layout and content

STEP 2 — MATCH:
Compare this slide to the Presentation Blueprint and find the most likely match.
Match using: slide title, key message, chart type, visible data, overall purpose.
- "high": obviously the same slide, no doubt
- "medium": likely the same slide with some differences
- "low": possibly the same slide but uncertain — flag for the student to check
- "unmatched": no blueprint slide plausibly corresponds to this PDF page
If unmatched: set matchedBlueprintSlideNumber to null, set all review fields (purposePreserved, keyMessageClear, chartAdequate) to null.

STEP 3 — REVIEW (only for matched slides):
- purposePreserved: did the final slide achieve the purpose stated in the blueprint?
- keyMessageClear: can an audience member easily read and understand the key message?
- chartAdequate: does the chart (if any) communicate the intended finding? Set null for text-only slides.
- missingElements: list specific content from the blueprint that is absent from this slide
- narrationNeedsAdjustment: would using the original draft narration be inaccurate for THIS slide as it actually appears?
- adjustmentGuidance: if adjustment is needed, what specifically should change? Empty string if not needed.
- fidelity: overall faithfulness to the blueprint

IMPORTANT: You are auditing, not redesigning. Be concrete and specific in missingElements and adjustmentGuidance.`;

// ── Prompt builder ────────────────────────────────────────────────────────────

function buildPrompt(req: ReviewRequest): string {
  const lines: string[] = [];

  if (req.researchContext) {
    lines.push(formatContextForPrompt(req.researchContext));
    lines.push("");
    lines.push("---");
    lines.push("");
  }

  lines.push("=== PRESENTATION STORY ===");
  lines.push(req.presentationStory);
  lines.push("");

  lines.push("=== PRESENTATION BLUEPRINT ===");
  lines.push(`Total planned slides: ${req.blueprint.slides.length}`);
  lines.push(`Title: ${req.blueprint.presentationTitle}`);
  lines.push("");

  for (const slide of req.blueprint.slides) {
    lines.push(`Blueprint Slide ${slide.slideNumber} [${slide.slideType}]`);
    lines.push(`  Purpose: ${slide.slidePurpose}`);
    lines.push(`  Question: ${slide.slideQuestion}`);
    lines.push(`  Key message: ${slide.keyMessage}`);
    lines.push(`  Visual: ${slide.recommendedVisual}`);
    lines.push("");
  }

  lines.push(`=== YOUR TASK ===`);
  lines.push(
    `I will show you ${req.images.length} PDF pages below, one image at a time. ` +
    `For each page, extract the snapshot, match to the blueprint, and review. ` +
    `Return one entry in the "slides" array per PDF page, numbered starting from 1.`
  );

  return lines.join("\n");
}

// ── User content builder (text + images interleaved) ─────────────────────────

function buildUserContent(
  req: ReviewRequest
): OpenAI.ChatCompletionContentPart[] {
  const parts: OpenAI.ChatCompletionContentPart[] = [
    { type: "text", text: buildPrompt(req) },
  ];

  for (let i = 0; i < req.images.length; i++) {
    parts.push({ type: "text", text: `PDF Page ${i + 1}:` });
    parts.push({
      type: "image_url",
      image_url: { url: req.images[i], detail: "high" },
    });
  }

  return parts;
}

// ── Merge AI output → NarrationReview ────────────────────────────────────────

function buildNarrationReview(
  ai: AIOutput,
  blueprintSlideCount: number
): NarrationReview {
  const matchedBlueprintNumbers = new Set(
    ai.slides
      .map((s) => s.matchedBlueprintSlideNumber)
      .filter((n): n is number => n !== null)
  );

  const unmatchedBlueprintSlides: number[] = [];
  for (let n = 1; n <= blueprintSlideCount; n++) {
    if (!matchedBlueprintNumbers.has(n)) unmatchedBlueprintSlides.push(n);
  }

  const slideSnapshots: SlideSnapshot[] = ai.slides.map((s) => ({
    pdfPageNumber: s.pdfPageNumber,
    detectedTitle: s.detectedTitle,
    visibleText: s.visibleText,
    detectedChartType: s.detectedChartType,
    detectedChartLabels: s.detectedChartLabels,
    visualSummary: s.visualSummary,
  }));

  const slideReviews: SlideReview[] = ai.slides.map((s) => ({
    pdfPageNumber: s.pdfPageNumber,
    matchedBlueprintSlideNumber: s.matchedBlueprintSlideNumber,
    matchConfidence: s.matchConfidence,
    matchReason: s.matchReason,
    purposePreserved: s.purposePreserved,
    keyMessageClear: s.keyMessageClear,
    chartAdequate: s.chartAdequate,
    missingElements: s.missingElements,
    narrationNeedsAdjustment: s.narrationNeedsAdjustment,
    adjustmentGuidance: s.adjustmentGuidance,
    fidelity: s.fidelity,
  }));

  return {
    overallFidelity: ai.overallFidelity,
    summary: ai.summary,
    slideSnapshots,
    slideReviews,
    unmatchedBlueprintSlides,
  };
}

// ── Route handler ─────────────────────────────────────────────────────────────

// Original handler, kept for reference. It is not exported, so it can never run.
// eslint-disable-next-line @typescript-eslint/no-unused-vars
async function legacyPost(request: NextRequest) {
  const refused = guardAiRequest(request, 4200000);
  if (refused) return refused;

  if (!process.env.OPENAI_API_KEY) {
    return NextResponse.json(
      { error: "AI is not configured. Add OPENAI_API_KEY to .env.local." },
      { status: 503 }
    );
  }

  try {
    const body = (await request.json()) as ReviewRequest;

    if (!body.images || body.images.length === 0) {
      return NextResponse.json(
        { error: "No slide images provided." },
        { status: 400 }
      );
    }

    if (!body.blueprint) {
      return NextResponse.json(
        { error: "No presentation blueprint provided." },
        { status: 400 }
      );
    }

    const response = await client.chat.completions.create({
      model: "gpt-4o",
      messages: [
        { role: "system", content: SYSTEM_PROMPT },
        { role: "user", content: buildUserContent(body) },
      ],
      response_format: {
        type: "json_schema",
        json_schema: {
          name: "presentation_review",
          strict: true,
          schema: RESPONSE_SCHEMA,
        },
      },
      max_tokens: 6000,
    });

    const content = response.choices[0].message.content;
    if (!content) {
      return NextResponse.json({ error: "No response from AI." }, { status: 500 });
    }

    const ai: AIOutput = JSON.parse(content);
    const review = buildNarrationReview(ai, body.blueprint.slides.length);

    return NextResponse.json(review);
  } catch (error) {
    console.error("Review presentation error:", error);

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
      { error: "Failed to review presentation. Please try again." },
      { status: 500 }
    );
  }
}

/** Retired (Phase 5): not part of the four-stage workflow, so its paid AI call is disabled. */
export async function POST() {
  return legacyAiDisabled();
}
