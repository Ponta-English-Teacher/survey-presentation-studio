import { NextRequest, NextResponse } from "next/server";
import OpenAI from "openai";
import { createOpenAIClient, guardAiRequest } from "@/lib/ai-guard";
import type { CoachRec } from "@/lib/coach";
import type { ResearchContext } from "@/lib/research-context";
import { formatContextForPrompt } from "@/lib/research-context";

const client = createOpenAIClient();

// ── Request types ─────────────────────────────────────────────────────────────

interface FindingInput {
  id: string;
  type: string;
  headline: string;
  title: string;
  /** Semantic observational description (what people do/are), not questionnaire language. */
  observation?: string;
  confidence: string;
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

interface CoachRequest {
  causeColumns: string[];
  resultColumns: string[];
  totalRespondents: number;
  findings: FindingInput[];
  researchContext?: ResearchContext;
}

// ── JSON schema for structured output ────────────────────────────────────────

const RESPONSE_SCHEMA = {
  type: "object",
  properties: {
    presentationStory: { type: "string" },
    recommendations: {
      type: "array",
      items: {
        type: "object",
        properties: {
          findingId: { type: "string" },
          displayTitle: { type: "string" },
          reason: { type: "string" },
        },
        required: ["findingId", "displayTitle", "reason"],
        additionalProperties: false,
      },
    },
    skipped: {
      type: "array",
      items: {
        type: "object",
        properties: {
          findingId: { type: "string" },
          reason: { type: "string" },
        },
        required: ["findingId", "reason"],
        additionalProperties: false,
      },
    },
  },
  required: ["presentationStory", "recommendations", "skipped"],
  additionalProperties: false,
} as const;

// ── System prompt ─────────────────────────────────────────────────────────────

const SYSTEM_PROMPT = `You are an experienced university research supervisor reviewing a student's survey findings before their classroom presentation.

Your reasoning MUST follow this sequence:

STEP 1 — EVALUATE THE RESEARCH QUESTION
Read the research question or hypothesis at the top of the user message (if one was provided).
Ask yourself: Is this hypothesis supported by the findings? Not supported? Partially? Or did something unexpected emerge instead?
This evaluation drives everything else.

STEP 2 — BUILD THE PRESENTATION STORY
Write a "presentationStory" — the single narrative thread that:
• Answers (or honestly confronts) the research question in 2–3 sentences
• The student can state at the start of their presentation to orient the audience
• Is something the audience would remember after the presentation ends

Priority order for story material:
1. RELATIONSHIP FINDINGS — these explain why something is the case. Build the story around one.
   Example: "Students with part-time jobs spend significantly more on clothing."
2. CATEGORY RANKINGS — these show which category is highest or lowest. Use one as setup context.
   Example: "Among spending categories, food ranks highest while transportation ranks lowest."
3. PARTICIPANT PROFILE — these describe who the respondents are. Use only as background.
   Example: "Most students live at home." — a fact, not a story.

If the hypothesis was supported → the story is the relationship finding that supports it.
If the hypothesis was not supported → the story is: "We expected X, but the data showed Y instead."
If no hypothesis was provided → the story is the single most surprising relationship or ranking.

STEP 3 — SELECT FINDINGS THAT SUPPORT THE STORY
The user message splits findings into three sections:
• PARTICIPANT PROFILE — who the respondents are. Use 1 maximum as a setup slide.
• CATEGORY RANKINGS — how categories compare to each other. Use 1 as an opening landscape slide when available.
• RELATIONSHIP FINDINGS — two-group comparisons. Recommend 1 primary + at most 1 supporting when good candidates exist.

Total recommendation: 2–4 findings for a 6–8 minute presentation.

For each finding, ask:
• Does this finding advance the story from Step 2?
• Would I, as a supervisor, spend one presentation minute on this?
• Would removing it make the presentation weaker or less clear?

Skip relationship findings when:
• The difference between the two groups is less than 20 percentage points in any direction
• One group has fewer than 8 respondents
• The relationship does not connect to the research question and is not independently surprising

Skip profile and ranking findings when:
• A relationship finding already implies the same fact
• The finding does not add context that the audience needs to understand the relationship

Write skip reasons that reference the research question or story, not just data quality.

Rules:
- Recommend 2–4 findings maximum for a 6–8 minute presentation
- Put recommendations in order: participant setup (if needed) → primary relationship → supporting relationship → conclusion finding
- displayTitle should be a short, friendly label the student can understand (not a raw column name)
- Account for EVERY finding — either recommend it or explain in the skipped array why you did not
- The student sees your reasoning and can override any suggestion — you are an advisor, not a gatekeeper`;

// ── Prompt builder ────────────────────────────────────────────────────────────

function pct(n: number, total: number): string {
  return `${Math.round((n / total) * 100)}%`;
}

function buildPrompt(req: CoachRequest): string {
  const { causeColumns, resultColumns, totalRespondents, findings, researchContext } = req;
  const lines: string[] = [];

  // Research mission always comes first
  if (researchContext) {
    lines.push(formatContextForPrompt(researchContext));
    lines.push("");
    lines.push("---");
    lines.push("");
  }

  lines.push("=== SURVEY CONTEXT ===");
  lines.push(`Respondents: ${totalRespondents} students (small university classroom survey)`);
  lines.push(`Independent variables (cause / participant profile): ${causeColumns.join(", ") || "(none)"}`);
  lines.push(`Dependent variables (result / outcome): ${resultColumns.join(", ") || "(none)"}`);
  lines.push("");

  // Split findings into three categories by type
  const profileFindings = findings.filter(
    (f) => f.type === "overall_pattern" || f.type === "comparison"
  );
  const rankingFindings = findings.filter(
    (f) => f.type === "cross_category_ranking"
  );
  const relationshipFindings = findings.filter(
    (f) => f.type === "relationship" || f.type === "inconclusive"
  );

  // ── Participant profile (background context) ────────────────────────────────
  lines.push("=== PARTICIPANT PROFILE (background context) ===");
  lines.push("Describe who the respondents are. Use at most 1 as a setup slide.");
  lines.push("");

  if (profileFindings.length === 0) {
    lines.push("(none)");
  } else {
    for (const f of profileFindings) {
      lines.push(`[ID: "${f.id}"] ${f.type} | ${f.confidence}`);
      lines.push(f.observation ?? f.headline);
      if (f.supportingCounts && f.supportingCounts.length > 0) {
        for (const col of f.supportingCounts) {
          for (const [label, count] of Object.entries(col.counts)) {
            lines.push(`  ${label}: ${count} (${pct(count, totalRespondents)})`);
          }
        }
      }
      lines.push("");
    }
  }

  // ── Category rankings (comparative landscape) ──────────────────────────────
  lines.push("=== CATEGORY RANKINGS (comparative landscape) ===");
  lines.push("Show which categories rank highest or lowest. Use 1 as an opening landscape slide when available.");
  lines.push("");

  if (rankingFindings.length === 0) {
    lines.push("(none)");
  } else {
    for (const f of rankingFindings) {
      lines.push(`[ID: "${f.id}"] cross_category_ranking | ${f.confidence}`);
      lines.push(f.observation ?? f.headline);
      if (f.supportingCounts && f.supportingCounts.length > 0) {
        lines.push(`Categories ranked (first = highest): ${f.supportingCounts.map((c) => c.column).join(", ")}`);
      }
      lines.push("");
    }
  }

  // ── Relationship findings (primary analytical candidates) ──────────────────
  lines.push("=== RELATIONSHIP FINDINGS (primary analytical candidates) ===");
  lines.push("Compare two groups of participants. BUILD YOUR STORY AROUND THESE.");
  lines.push("Recommend 1 primary + at most 1 supporting.");
  lines.push("");

  if (relationshipFindings.length === 0) {
    lines.push("(none — fall back to category rankings or participant profile)");
  } else {
    for (const f of relationshipFindings) {
      lines.push(`[ID: "${f.id}"] ${f.type} | ${f.confidence}`);
      lines.push(f.observation ?? f.headline);

      if (f.pivot) {
        const p = f.pivot;
        const warn =
          p.balance === "very_limited"
            ? " — VERY SMALL GROUPS"
            : p.balance === "uneven"
            ? " — uneven groups"
            : "";
        lines.push(`Cross-tab: "${p.causeColumn}" × "${p.resultColumn}" (n=${p.grand})${warn}`);
        for (let ri = 0; ri < p.rowLabels.length; ri++) {
          const rowTotal = p.rowTotals[ri];
          const cells = p.colLabels.map((col, ci) => {
            const count = p.cells[ri][ci];
            return rowTotal > 0
              ? `${col}: ${count} (${pct(count, rowTotal)})`
              : `${col}: ${count}`;
          });
          lines.push(`  ${p.rowLabels[ri]} (n=${rowTotal}): ${cells.join(", ")}`);
        }
      }

      lines.push("");
    }
  }

  lines.push("=== YOUR TASK ===");
  lines.push("Follow the three-step reasoning sequence from your system instructions.");
  lines.push("Account for EVERY finding — either recommend it or explain in skipped why not.");

  return lines.join("\n");
}

// ── Route handler ─────────────────────────────────────────────────────────────

export async function POST(request: NextRequest) {
  const refused = guardAiRequest(request, 1000000);
  if (refused) return refused;

  if (!process.env.OPENAI_API_KEY) {
    return NextResponse.json(
      { error: "AI is not configured. Add OPENAI_API_KEY to .env.local." },
      { status: 503 }
    );
  }

  try {
    const body = (await request.json()) as CoachRequest;

    if (!body.findings || body.findings.length === 0) {
      return NextResponse.json(
        { error: "No findings provided." },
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
          name: "coach_recommendation",
          strict: true,
          schema: RESPONSE_SCHEMA,
        },
      },
    });

    const content = response.choices[0].message.content;
    if (!content) {
      return NextResponse.json({ error: "No response from AI." }, { status: 500 });
    }

    const rec: CoachRec = JSON.parse(content);

    // Validate that all returned findingIds exist in the input
    const validIds = new Set(body.findings.map((f) => f.id));
    rec.recommendations = rec.recommendations.filter((r) => validIds.has(r.findingId));
    rec.skipped = rec.skipped.filter((s) => validIds.has(s.findingId));

    return NextResponse.json(rec);
  } catch (error) {
    console.error("Coach recommendation error:", error);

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
      { error: "Failed to generate recommendation. Please try again." },
      { status: 500 }
    );
  }
}
