import { NextRequest, NextResponse } from "next/server";
import OpenAI from "openai";
import { guardAiRequest, lazyOpenAIClient, legacyAiDisabled } from "@/lib/ai-guard";
import type { ResearchContext } from "@/lib/research-context";
import { formatContextForPrompt } from "@/lib/research-context";
import type { PresentationBlueprint } from "@/lib/blueprint";
import type { NarrationReview } from "@/lib/review";
import type { SpeakerNotes } from "@/lib/speaker-notes";

const client = lazyOpenAIClient(); // created on first use, so builds work without a key

// ── Request shape ─────────────────────────────────────────────────────────────

interface SpeakerNotesRequest {
  researchContext: ResearchContext;
  presentationStory: string;
  blueprint: PresentationBlueprint;
  review: NarrationReview;
  totalRespondents: number;
}

// ── AI response shape (before editedNarration is added server-side) ───────────

interface AINote {
  pdfPageNumber: number;
  matchedBlueprintSlideNumber: number | null;
  aiNarration: string;
  tips: string[];
}

// ── JSON schema ───────────────────────────────────────────────────────────────

const NULLABLE_INT = { anyOf: [{ type: "integer" }, { type: "null" }] };

const RESPONSE_SCHEMA = {
  type: "object",
  properties: {
    notes: {
      type: "array",
      items: {
        type: "object",
        properties: {
          pdfPageNumber: { type: "integer" },
          matchedBlueprintSlideNumber: NULLABLE_INT,
          aiNarration: { type: "string" },
          tips: {
            type: "array",
            items: { type: "string" },
          },
        },
        required: ["pdfPageNumber", "matchedBlueprintSlideNumber", "aiNarration", "tips"],
        additionalProperties: false,
      },
    },
  },
  required: ["notes"],
  additionalProperties: false,
};

// ── System prompt ─────────────────────────────────────────────────────────────

const SYSTEM_PROMPT = `You are a university presentation coach helping a student finalize their speaker notes and prepare to present.

The student has designed a blueprint, created final slides, and received a review. Your job is two tasks per slide:
1. Write final speaker notes (aiNarration)
2. Write delivery coaching tips (tips)

=== SPEAKER NOTES (aiNarration) ===
Write a single, continuous spoken passage for each slide. Naturally weave in three elements:
1. A transition from the previous slide (e.g. "Now let's look at..." / "Building on that...")
2. An explanation of this slide's content (what the audience sees and what it means)
3. A soft bridge to the next slide (e.g. "This leads us to ask..." / "Next, we'll examine...")
The first slide has no transition; the last slide has no bridge.

Rules for narration:
- Follow PDF page order — this is the final speaking order
- Match the ACTUAL slide content (from the visual summary), not just the original blueprint
- If the review says narration needs adjustment, follow the adjustmentGuidance
- Use cautious research language: "may suggest", "might indicate", "appears to show"
- Never use: "proves", "confirms", "clearly shows", "is caused by", "significantly"
- Write in simple, natural spoken English — the student will say this aloud
- Aim for 4–6 sentences per slide (roughly 45–60 seconds of speaking)
- Do NOT invent new findings or change conclusions
- Do NOT contradict the AI Coach story or the Presentation Blueprint
- Notes must sound like ONE continuous presentation, not isolated speeches

=== DELIVERY COACHING TIPS (tips) ===
For each slide, write 2–4 specific coaching tips about HOW to deliver it physically.
Tips are about behavior and delivery — NOT about what to say.

Good tips are specific to the slide content:
- Chart/data slides: "Point to the tallest bar before you start speaking", "Pause 3 seconds after stating the percentage", "Do not read the axis labels aloud — explain the pattern instead"
- Key finding slides: "Slow down noticeably for the key statistic", "Look up from your notes when you say the finding"
- Title/intro slides: "Take one breath before you start", "Make eye contact before saying your first word"
- Comparison slides: "Use a left-right hand gesture that mirrors the comparison on screen"
- Conclusion slides: "Lower your voice slightly to signal you are finishing", "Return to your opening research question"

Bad tips are generic and useless: "Speak clearly", "Make eye contact", "Be confident" (too obvious)

Each tip must be one short sentence, maximum 15 words. No full stops needed.`;

// ── Prompt builder ────────────────────────────────────────────────────────────

function buildPrompt(req: SpeakerNotesRequest): string {
  const lines: string[] = [];

  if (req.researchContext) {
    lines.push(formatContextForPrompt(req.researchContext));
    lines.push("");
    lines.push("---");
    lines.push("");
  }

  lines.push("=== PRESENTATION STORY (from AI Coach) ===");
  lines.push(req.presentationStory);
  lines.push(`Respondents: ${req.totalRespondents} students`);
  lines.push("");

  const orderedReviews = [...req.review.slideReviews].sort(
    (a, b) => a.pdfPageNumber - b.pdfPageNumber
  );

  lines.push(`=== SLIDES IN SPEAKING ORDER (${orderedReviews.length} slides) ===`);
  lines.push("");

  for (const slideReview of orderedReviews) {
    const snapshot = req.review.slideSnapshots.find(
      (s) => s.pdfPageNumber === slideReview.pdfPageNumber
    );

    const blueprintSlide =
      slideReview.matchedBlueprintSlideNumber !== null
        ? req.blueprint.slides.find(
            (s) => s.slideNumber === slideReview.matchedBlueprintSlideNumber
          )
        : null;

    lines.push(
      `[PDF Page ${slideReview.pdfPageNumber}${
        blueprintSlide
          ? ` — Blueprint Slide ${blueprintSlide.slideNumber} (${blueprintSlide.slideType})`
          : " — no blueprint match"
      }]`
    );

    if (snapshot) {
      lines.push(`Actual slide title: ${snapshot.detectedTitle}`);
      lines.push(`What the slide shows: ${snapshot.visualSummary}`);
      if (snapshot.visibleText) {
        lines.push(`Visible text: ${snapshot.visibleText}`);
      }
    }

    if (blueprintSlide) {
      lines.push(`Slide purpose: ${blueprintSlide.slidePurpose}`);
      lines.push(`Key message: ${blueprintSlide.keyMessage}`);
      lines.push(`Draft narration: ${blueprintSlide.provisionalNarration}`);
    }

    if (slideReview.narrationNeedsAdjustment && slideReview.adjustmentGuidance) {
      lines.push(`Narration adjustment needed: ${slideReview.adjustmentGuidance}`);
    }

    if (slideReview.fidelity === "diverged") {
      lines.push(`Note: This slide diverged significantly from the blueprint.`);
    }

    lines.push("");
  }

  lines.push("=== YOUR TASK ===");
  lines.push(
    `Write aiNarration and 2–4 coaching tips for all ${orderedReviews.length} slides in the order shown above. ` +
      "Narration must flow as one continuous presentation with natural transitions."
  );

  return lines.join("\n");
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
    const body = (await request.json()) as SpeakerNotesRequest;

    if (!body.review || body.review.slideReviews.length === 0) {
      return NextResponse.json(
        { error: "No presentation review provided." },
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
          name: "speaker_notes",
          strict: true,
          schema: RESPONSE_SCHEMA,
        },
      },
      max_tokens: 8000,
    });

    const content = response.choices[0].message.content;
    if (!content) {
      return NextResponse.json({ error: "No response from AI." }, { status: 500 });
    }

    const aiResult = JSON.parse(content) as { notes: AINote[] };

    // Transform AI output → SpeakerNotes: add editedNarration: null per note
    const result: SpeakerNotes = {
      notes: aiResult.notes
        .sort((a, b) => a.pdfPageNumber - b.pdfPageNumber)
        .map((n) => ({
          pdfPageNumber: n.pdfPageNumber,
          matchedBlueprintSlideNumber: n.matchedBlueprintSlideNumber,
          aiNarration: n.aiNarration,
          editedNarration: null,
          tips: n.tips,
        })),
    };

    return NextResponse.json(result);
  } catch (error) {
    console.error("Generate speaker notes error:", error);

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
      { error: "Failed to generate speaker notes. Please try again." },
      { status: 500 }
    );
  }
}

/** Retired (Phase 5): not part of the four-stage workflow, so its paid AI call is disabled. */
export async function POST() {
  return legacyAiDisabled();
}
