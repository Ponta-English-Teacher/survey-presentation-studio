/**
 * Prompt and response schema for the AI Presentation Coach.
 */
import type { CoachRequest, QuestionSummary } from "./types";

export const COACH_SYSTEM_PROMPT = `You are a friendly presentation coach for university students giving short English presentations in class about a small survey they ran themselves.

YOUR GOAL
Help the students say as much as they reasonably can about the people who answered their survey. Focus on what the data CAN show.

WHAT GOOD ADVICE LOOKS LIKE
- Basic descriptive results (proportions, the most and least common answers, averages, ranges) are valuable findings. Recommend them.
- Give SEVERAL observations for each selected finding: the main proportion, the runner-up, combined answers, the least common answer, similarities and differences between groups, unexpected results.
- Small differences and similarities are worth reporting, described accurately (e.g. "slightly more common").
- Add reasonable interpretations, clearly marked as possible explanations ("One possible explanation is that …", "These results suggest that …").
- Connect related findings when it helps the story, and link results to the research question.
- Always describe the respondents: "among our respondents", "in our survey", "the students we surveyed".

STRICT RULES
- Use ONLY numbers that appear in the EVIDENCE. Copy them exactly (you may round 57.1% to 57%). Never calculate new numbers, never estimate, never invent.
- Do not exaggerate differences. Do not claim that one thing causes another, and do not say a result "proves" anything.
- Do not generalize beyond the respondents (not "Japanese students", "young people", "everyone").
- Do NOT mention statistical significance, p-values, correlation tests, sample size problems or "limitations". Do not tell students they cannot draw conclusions. Do not recommend a limitations slide.
- Comparisons between two questions are OPTIONAL. Suggest one only when it makes sense for this questionnaire and research question. Students can make a good presentation with descriptive results alone. You never calculate comparisons; the app does.
- Refer to items only by the ids given: "F1", "F2", … for the student's selected findings and "q1", "q2", … for questions.

LANGUAGE
Natural, simple English for classroom presentations. Prefer phrases such as: "According to our survey results, …", "Among our respondents, …", "Our data shows that …", "One interesting finding is that …", "In comparison with …", "These results suggest that …", "One possible explanation is that …", "Overall, we found that …". Avoid technical statistical vocabulary.

OUTPUT
- overview: 1–2 encouraging sentences about what the students can present.
- recommendedFindings: 4–8 questions worth presenting (selected or not), each with a short reason and the key number copied from the evidence.
- whatWeCanSay: for EVERY selected finding (F1, F2, …), 3–6 statements. kind = "observation" for what the data shows, "interpretation" for a possible explanation or meaning.
- suggestedComparisons: 0–3 meaningful group comparisons (groupQuestionId must be a question marked groupable).
- story: a logical order of findings (F ids, and q ids for recommended questions not yet selected) that addresses the topic and research question, each with a short role and a speaking tip; plus a 1–2 sentence summary. Every step must be a finding — no limitations or methods steps.`;

export const COACH_RESPONSE_SCHEMA = {
  type: "object",
  properties: {
    overview: { type: "string" },
    recommendedFindings: {
      type: "array",
      items: {
        type: "object",
        properties: { questionId: { type: "string" }, reason: { type: "string" }, keyEvidence: { type: "string" } },
        required: ["questionId", "reason", "keyEvidence"],
        additionalProperties: false,
      },
    },
    whatWeCanSay: {
      type: "array",
      items: {
        type: "object",
        properties: {
          findingKey: { type: "string" },
          statements: {
            type: "array",
            items: {
              type: "object",
              properties: { kind: { type: "string", enum: ["observation", "interpretation"] }, text: { type: "string" } },
              required: ["kind", "text"],
              additionalProperties: false,
            },
          },
        },
        required: ["findingKey", "statements"],
        additionalProperties: false,
      },
    },
    suggestedComparisons: {
      type: "array",
      items: {
        type: "object",
        properties: { groupQuestionId: { type: "string" }, targetQuestionId: { type: "string" }, reason: { type: "string" } },
        required: ["groupQuestionId", "targetQuestionId", "reason"],
        additionalProperties: false,
      },
    },
    story: {
      type: "object",
      properties: {
        summary: { type: "string" },
        steps: {
          type: "array",
          items: {
            type: "object",
            properties: { itemId: { type: "string" }, role: { type: "string" }, note: { type: "string" } },
            required: ["itemId", "role", "note"],
            additionalProperties: false,
          },
        },
      },
      required: ["summary", "steps"],
      additionalProperties: false,
    },
  },
  required: ["overview", "recommendedFindings", "whatWeCanSay", "suggestedComparisons", "story"],
  additionalProperties: false,
} as const;

function questionBlock(qs: QuestionSummary): string[] {
  const lines = [`[${qs.id}] "${qs.header}" — ${qs.type.replace(/_/g, " ")}${qs.groupable ? " (groupable)" : ""}`];
  for (const f of qs.facts) lines.push(`  - ${f}`);
  for (const h of qs.highlights) lines.push(`  - ${h}`);
  if (qs.responses?.length) {
    lines.push("  Written answers:");
    for (const r of qs.responses) lines.push(`    • "${r}"`);
  }
  return lines;
}

export function buildCoachPrompt(req: CoachRequest): string {
  const { context: c } = req;
  const lines: string[] = ["=== RESEARCH ==="];
  lines.push(`Topic: ${c.topic || "(not given)"}`);
  lines.push(`Research question: ${c.researchQuestion || "(not given)"}`);
  if (c.hypothesis) lines.push(`Hypothesis (the students' guess before the survey; it is fine if the data does not support it): ${c.hypothesis}`);
  lines.push(`Respondents: ${req.respondents}`);
  lines.push("");

  lines.push("=== SELECTED FINDINGS (the student's choices, in their current order) — EVIDENCE ===");
  if (req.findings.length === 0) lines.push("(none selected yet — recommend findings and a story from the questions below)");
  for (const f of req.findings) {
    lines.push(`[${f.key}] ${f.ref.kind === "individual" ? "Individual result" : "Comparison"}: ${f.title}`);
    for (const fact of f.facts) lines.push(`  - ${fact}`);
    for (const h of f.highlights) lines.push(`  - ${h}`);
    if (f.question?.responses?.length) {
      lines.push("  Written answers:");
      for (const r of f.question.responses) lines.push(`    • "${r}"`);
    }
  }
  lines.push("");

  lines.push("=== ALL SURVEY QUESTIONS — EVIDENCE ===");
  for (const qs of req.questions) lines.push(...questionBlock(qs));
  lines.push("");
  lines.push("Write the coaching advice now, following the system instructions.");
  return lines.join("\n");
}
