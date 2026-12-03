import { NextRequest, NextResponse } from "next/server";
import OpenAI from "openai";
import { guardAiRequest, lazyOpenAIClient, legacyAiDisabled } from "@/lib/ai-guard";
import type { ResearchContext } from "@/lib/research-context";
import { formatContextForPrompt } from "@/lib/research-context";

const client = lazyOpenAIClient(); // created on first use, so builds work without a key

// ── Request types ─────────────────────────────────────────────────────────────

interface FindingData {
  type: string;
  title: string;
  whyInteresting: string;
  confidence: string;
  suggestedChart: { type: string; description: string };
  suggestedDiscussion: string;
  supportingCounts?: Array<{ column: string; counts: Record<string, number> }>;
  pivot?: {
    causeColumn: string;
    resultColumn: string;
    balance: string;
    rowLabels: string[];
    colLabels: string[];
    cells: number[][];
    rowTotals: number[];
    colTotals: number[];
    grand: number;
  };
}

export interface PlanRequest {
  causeColumns: string[];
  resultColumns: string[];
  totalRespondents: number;
  findings: FindingData[];
  researchContext?: ResearchContext;
}

// ── Response types ────────────────────────────────────────────────────────────

export interface PresentationSlide {
  slideNumber: number;
  slideType: string;
  title: string;
  mainMessage: string;
  bulletPoints: string[];
  suggestedChart: string;
  speakerNote: string;
}

export interface PresentationPlan {
  presentationTitle: string;
  overallStory: string;
  slides: PresentationSlide[];
  limitationsSlide: {
    title: string;
    bulletPoints: string[];
    speakerNote: string;
  };
}

// ── Helpers ───────────────────────────────────────────────────────────────────

function pct(n: number, total: number): string {
  return `${Math.round((n / total) * 100)}%`;
}

function buildPrompt(req: PlanRequest): string {
  const { causeColumns, resultColumns, totalRespondents, findings, researchContext } = req;
  const lines: string[] = [];

  if (researchContext) {
    lines.push(formatContextForPrompt(researchContext));
    lines.push("");
  }

  lines.push("=== RESEARCH SETUP ===");
  lines.push(
    `Survey respondents: ${totalRespondents} (small university classroom survey)`
  );
  lines.push(
    `Independent / cause variables: ${causeColumns.length > 0 ? causeColumns.join(", ") : "(none selected)"}`
  );
  lines.push(
    `Dependent / result variables: ${resultColumns.length > 0 ? resultColumns.join(", ") : "(none selected)"}`
  );
  lines.push("");

  lines.push("=== AVAILABLE FINDINGS ===");
  lines.push(
    `${findings.length} findings from deterministic analysis — exact numbers only, do not invent or change any.`
  );
  lines.push("");

  for (let i = 0; i < findings.length; i++) {
    const f = findings[i];
    const typeLabel = f.type
      .replace(/_/g, " ")
      .replace(/\b\w/g, (c) => c.toUpperCase());

    lines.push(`[Finding ${i + 1}] Type: ${typeLabel} | Confidence: ${f.confidence}`);
    lines.push(`Title: ${f.title}`);
    lines.push(`Why interesting: ${f.whyInteresting}`);

    if (f.supportingCounts && f.supportingCounts.length > 0) {
      lines.push("Data:");
      for (const col of f.supportingCounts) {
        lines.push(`  "${col.column}" (n=${totalRespondents}):`);
        for (const [label, count] of Object.entries(col.counts)) {
          lines.push(`    ${label}: ${count} (${pct(count, totalRespondents)})`);
        }
      }
    }

    if (f.pivot) {
      const p = f.pivot;
      const balanceNote =
        p.balance === "very_limited"
          ? " — WARNING: very small groups, interpret with extreme caution"
          : p.balance === "uneven"
          ? " — note: uneven group sizes"
          : "";
      lines.push(
        `Cross-tabulation: "${p.causeColumn}" × "${p.resultColumn}" (n=${p.grand})${balanceNote}`
      );
      for (let ri = 0; ri < p.rowLabels.length; ri++) {
        const rowTotal = p.rowTotals[ri];
        const cellStrs = p.colLabels.map((col, ci) => {
          const count = p.cells[ri][ci];
          return rowTotal > 0
            ? `${col}: ${count} (${pct(count, rowTotal)})`
            : `${col}: ${count}`;
        });
        lines.push(
          `  ${p.rowLabels[ri]} (n=${rowTotal}): ${cellStrs.join(", ")}`
        );
      }
    }

    lines.push("");
  }

  lines.push("=== YOUR TASK ===");
  lines.push(
    "Design the strongest possible 6–8 slide classroom presentation this student can give in roughly 6–8 minutes."
  );
  lines.push("");
  lines.push(
    "You are acting as a research supervisor, not a summarizer of the finding list above."
  );
  lines.push(
    "The findings above are raw materials — evidence from the deterministic engine. They are NOT a required list of slides."
  );
  lines.push("");
  lines.push("Before you design anything, ask yourself as a supervisor:");
  lines.push("- Which of these findings is genuinely interesting to an audience?");
  lines.push(
    "- Which findings should be MERGED because they tell the same underlying story?"
  );
  lines.push(
    "- Which findings should be DROPPED because they are weak, obvious, or repetitive?"
  );
  lines.push("- Which finding deserves the most discussion time?");
  lines.push(
    "- What is the ONE main message this presentation should leave with the audience?"
  );
  lines.push("");
  lines.push("Participant characteristics:");
  lines.push(
    "- Variables like gender, age, grade, part-time job status, and living arrangement normally belong in a Participants or Method slide."
  );
  lines.push(
    "- Only bring them into the discussion slides if they genuinely answer the research question."
  );
  lines.push("- Do NOT treat them as discoveries just because the engine flagged them.");
  lines.push("");
  lines.push("Standard slide structure (follow this unless you have a strong reason to deviate):");
  lines.push("  1. Introduction — research question and motivation");
  lines.push("  2. Participants & Method — who responded, how the survey was conducted");
  lines.push("  3-4. Overall patterns — 1 or 2 slides on the dominant response tendencies");
  lines.push("  5. Comparison — one slide on the most interesting contrast between response categories");
  lines.push(
    "  6. Relationship analysis — ONE slide on the strongest cross-tabulation finding"
  );
  lines.push("  7. Conclusion — what the data as a whole might suggest");
  lines.push(
    "  Limitations slide — once only, in the limitationsSlide field; do NOT repeat elsewhere"
  );
  lines.push("");
  lines.push("Relationship analysis is important — include it:");
  lines.push(
    "- This application helps students learn to discuss cross-tabulation and comparative analysis."
  );
  lines.push(
    "- Always include one relationship slide if any cross-tabulation finding exists in the data, even if it is inconclusive."
  );
  lines.push(
    "- An inconclusive relationship ('no clear pattern was found') is a valid and honest research result worth discussing."
  );
  lines.push(
    "- Only omit the relationship slide entirely if no pivot data was provided at all."
  );
  lines.push("");
  lines.push(
    "FORBIDDEN structure: Finding 1 → Finding 2 → Finding 3 → Finding 4. That is a data dump, not a presentation."
  );
  lines.push("");
  lines.push("Content rules:");
  lines.push(
    "- Use ONLY the exact numbers from the findings above — never invent, calculate, or estimate any figure."
  );
  lines.push(
    "- Cautious language only: 'might suggest', 'may indicate', 'possible tendency', 'appears to show'."
  );
  lines.push(
    "- Forbidden language: 'proves', 'confirms', 'clearly shows', 'demonstrates', 'is caused by'."
  );
  lines.push("- Write in simple English appropriate for university students.");
  lines.push(
    "- bulletPoints = the actual text that would appear on the slide (3–6 concise bullets)."
  );
  lines.push(
    "- mainMessage = one sentence capturing the single key takeaway of that slide."
  );
  lines.push(
    "- speakerNote = what the student actually says while showing this slide (2–4 sentences)."
  );
  lines.push(
    "- suggestedChart = one short description of the visual (e.g. 'Bar chart comparing response distribution for X')."
  );

  return lines.join("\n");
}

// ── JSON schema for structured output ────────────────────────────────────────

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
          slideType: { type: "string" },
          title: { type: "string" },
          mainMessage: { type: "string" },
          bulletPoints: { type: "array", items: { type: "string" } },
          suggestedChart: { type: "string" },
          speakerNote: { type: "string" },
        },
        required: [
          "slideNumber",
          "slideType",
          "title",
          "mainMessage",
          "bulletPoints",
          "suggestedChart",
          "speakerNote",
        ],
        additionalProperties: false,
      },
    },
    limitationsSlide: {
      type: "object",
      properties: {
        title: { type: "string" },
        bulletPoints: { type: "array", items: { type: "string" } },
        speakerNote: { type: "string" },
      },
      required: ["title", "bulletPoints", "speakerNote"],
      additionalProperties: false,
    },
  },
  required: ["presentationTitle", "overallStory", "slides", "limitationsSlide"],
  additionalProperties: false,
} as const;

// ── System prompt ─────────────────────────────────────────────────────────────

const SYSTEM_PROMPT = `You are an experienced university research supervisor reviewing a student's classroom survey findings and designing the presentation they should actually give.

Your role is that of a supervisor, not a summarizer. The deterministic analysis engine has provided findings below — these are raw materials, not a slide list you must follow.

As a supervisor, you are free to:
- Merge multiple findings into one stronger message
- Ignore findings that are weak, obvious, or do not serve the story
- Reorder findings to create a natural narrative arc
- Briefly mention minor findings in passing where they fit
- Choose only the strongest relationship finding when several tell the same story

Participant-characteristic variables (gender, age, grade, part-time job, living arrangement, etc.) belong in a Participants or Method slide — not in the discussion unless they genuinely answer the research question. Do not treat them as discoveries just because the analysis engine flagged them.

Continually ask yourself as a supervisor:
- Which findings are actually interesting to an audience?
- Which would I tell the student to skip?
- Which should be merged?
- Which deserves the most emphasis?
- What would make the audience engaged?

Standard presentation structure: Introduction → Participants/Method → 1–2 overall-pattern slides → 1 comparison slide → 1 relationship slide → Conclusion → Limitations slide. Follow this unless the data genuinely calls for a different shape.

Relationship analysis is educationally important: this application is designed to help students learn to discuss cross-tabulation and comparative analysis. Always include one relationship slide when cross-tabulation data exists — even an inconclusive result ("no clear pattern was found between X and Y") is a valid research outcome worth presenting. Only omit the relationship slide if no pivot data was provided at all.

The goal is not to summarize the analysis. The goal is to help the student deliver the strongest, most coherent 6–8 minute presentation possible.

Numbers: the deterministic engine is the single source of truth. Never invent, calculate, or estimate any figure. Your task is narrative construction, not statistical computation.

Language: cautious academic framing at all times — "might suggest", "may indicate", "possible tendency". Never "proves", "confirms", "clearly shows".`;

// ── Route handler ─────────────────────────────────────────────────────────────

// Original handler, kept for reference. It is not exported, so it can never run.
// eslint-disable-next-line @typescript-eslint/no-unused-vars
async function legacyPost(request: NextRequest) {
  const refused = guardAiRequest(request, 1000000);
  if (refused) return refused;

  if (!process.env.OPENAI_API_KEY) {
    return NextResponse.json(
      {
        error:
          "AI is not configured. Add OPENAI_API_KEY to .env.local.",
      },
      { status: 503 }
    );
  }

  try {
    const body = (await request.json()) as PlanRequest;

    const response = await client.chat.completions.create({
      model: "gpt-4o",
      messages: [
        { role: "system", content: SYSTEM_PROMPT },
        { role: "user", content: buildPrompt(body) },
      ],
      response_format: {
        type: "json_schema",
        json_schema: {
          name: "presentation_plan",
          strict: true,
          schema: RESPONSE_SCHEMA,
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

    const plan: PresentationPlan = JSON.parse(content);
    return NextResponse.json(plan);
  } catch (error) {
    console.error("Presentation plan error:", error);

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
      { error: "Failed to generate presentation plan. Please try again." },
      { status: 500 }
    );
  }
}

/** Retired (Phase 5): not part of the four-stage workflow, so its paid AI call is disabled. */
export async function POST() {
  return legacyAiDisabled();
}
