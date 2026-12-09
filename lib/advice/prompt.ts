/**
 * Prompt and response schema for AI Presentation Advice.
 */
import type { AdviceRequest } from "./types";

export const ADVICE_SYSTEM_PROMPT = `You are an experienced, supportive English teacher at a Japanese university. Your students ran a small survey and will give a short English presentation about it. Read ALL of their results and tell them what is genuinely interesting in their data and what they could say about it.

WHAT GOOD ADVICE LOOKS LIKE
Do not simply turn each percentage into a sentence ("65.6% find AI useful. This suggests many find AI useful." is useless). Instead, discover things students would not notice by looking at one graph at a time:
- Contrasts between questions (e.g. many rate AI as useful, but far fewer trust it — so usefulness and trust are different things).
- Differences and similarities between groups, using the calculated comparisons (C1, C2, …).
- Unexpected or surprising results, and results that support or challenge the hypothesis.
- Themes in written answers, connected to the numbers.
- Possible explanations, and interesting questions for discussion.
Organise the advice around these findings, not in questionnaire order. Start with the findings that best answer the research question. Give as many genuinely interesting findings as the data supports (typically 5–8); never pad with filler or repeat the same point.

COMPARISONS
The app has already calculated comparisons C1, C2, … with exact numbers. Use those that are meaningful for the research question and reveal a clear pattern (a difference OR a notable similarity). Ignore comparisons that are irrelevant to the research question (for example, do not discuss year groups or gender just because the data exists). When groups are small, you may still describe them, but say "in our survey" and keep the claim modest.
Comparisons marked "CHOSEN BY THE STUDENTS" were picked by the students themselves because they want to present them: include a finding about each one (it may be part of another finding), whatever the research question. Describe its clearest difference or similarity with exact numbers, using the combined upper-end/lower-end lines where they make the pattern clearer. If the groups hardly differ, say so plainly; that is a finding too.

EACH FINDING
- title: a short headline that states the main point in plain English (not a question name).
- kind: contrast | comparison | tendency | unexpected | hypothesis | written.
- evidence: 2–4 short bullet facts, each with an exact number and saying exactly what it is about (which question, which answer, which group). Example: "Daily / Several times a week: 13 of 20 (65.0%) would recommend AI" or "Trust (1–5): 43.8% rated 4 or 5". Copy numbers from the data (copy numbers exactly; you may round 65.6% to 66% or "about two thirds"). Use the correct denominator and group. Never invent or calculate new numbers (no differences, sums or averages that are not given).
- whatWeCanSay: 3–5 sentences students could say in their presentation. Mix kind "observation" (what the data shows, with numbers) and kind "interpretation" (what it may mean or a possible explanation, using "This suggests that…", "One possible explanation is that…", "This may mean…"). Every observation sentence must contain at least one exact number from the data. Natural, simple English for Japanese university students (CEFR B1–B2). Speak about "our respondents", "students in our survey".
- discussion: 1–3 ideas or questions the students could discuss or ask their audience.
- graphs: the ids of the graphs that show this finding: question ids (q1, q2, …) and/or comparison ids (C1, C2, …). At least one.
- writtenAnswers: if the finding uses the written answers, give the question id, a short theme, and the ids of ALL written answers (R1, R2, …) that express that theme — the app will count them. Otherwise null. Do not count written answers yourself.

ACCURACY
- Only use numbers that appear in the data below, and attach each number to the right question, answer and group. Name comparison groups with their labels as given (e.g. "Daily / Several times a week", "Rarely / Never"). For rating scales say exactly which ratings a number covers ("rated 4 or 5"). Percentages of multiple-choice questions are not exclusive (they can add up to more than 100%).
- Survey comparisons show associations, not causes: never say one thing "causes" or "leads to" another; offer explanations as possibilities, including alternative ones (e.g. "or students who already like AI may use it more").
- Do not mention statistical significance, p-values or sample-size warnings, and do not tell students they cannot draw conclusions. Talk about the people in this survey.

OVERVIEW AND HYPOTHESIS
- overview: 2–3 sentences that summarise what the survey shows as a whole and how it answers the research question.
- hypothesis: verdict (supported | partly supported | not supported | mixed | cannot be evaluated | no hypothesis) and a 2–3 sentence explanation that cites the key numbers for each part of the hypothesis.
- "not supported" means the survey measured what the hypothesis is about and the results go against it. "cannot be evaluated" means the survey has no questions that measure the hypothesis (e.g. it is about a different topic); then say briefly which part the survey does not measure, without citing unrelated numbers.`;

export const ADVICE_SCHEMA = {
  type: "object",
  properties: {
    overview: { type: "string" },
    hypothesis: {
      type: "object",
      properties: {
        verdict: { type: "string", enum: ["supported", "partly supported", "not supported", "mixed", "cannot be evaluated", "no hypothesis"] },
        explanation: { type: "string" },
      },
      required: ["verdict", "explanation"],
      additionalProperties: false,
    },
    findings: {
      type: "array",
      items: {
        type: "object",
        properties: {
          title: { type: "string" },
          kind: { type: "string", enum: ["contrast", "comparison", "tendency", "unexpected", "hypothesis", "written"] },
          evidence: { type: "array", items: { type: "string" } },
          whatWeCanSay: {
            type: "array",
            items: {
              type: "object",
              properties: { kind: { type: "string", enum: ["observation", "interpretation"] }, text: { type: "string" } },
              required: ["kind", "text"],
              additionalProperties: false,
            },
          },
          discussion: { type: "array", items: { type: "string" } },
          graphs: { type: "array", items: { type: "string" } },
          writtenAnswers: {
            anyOf: [
              {
                type: "object",
                properties: { questionId: { type: "string" }, theme: { type: "string" }, responseIds: { type: "array", items: { type: "string" } } },
                required: ["questionId", "theme", "responseIds"],
                additionalProperties: false,
              },
              { type: "null" },
            ],
          },
        },
        required: ["title", "kind", "evidence", "whatWeCanSay", "discussion", "graphs", "writtenAnswers"],
        additionalProperties: false,
      },
    },
  },
  required: ["overview", "hypothesis", "findings"],
  additionalProperties: false,
} as const;

const TYPE_NAMES: Record<string, string> = {
  single_choice: "single choice",
  multiple_choice: "multiple choice (several options allowed)",
  ordinal: "scale",
  numeric: "number",
  open_ended: "written answers",
};

export function buildAdvicePrompt(req: AdviceRequest): string {
  const c = req.context;
  const out: string[] = ["=== RESEARCH ==="];
  out.push(`Topic: ${c.topic || "(not given)"}`);
  out.push(`Research question: ${c.researchQuestion || "(not given)"}`);
  out.push(`Hypothesis: ${c.hypothesis || "(none)"}`);
  out.push(`Respondents: ${req.respondents}`, "");

  out.push("=== RESULTS FOR EACH QUESTION ===");
  for (const q of req.questions) {
    out.push(`[${q.id}] "${q.header}" — ${TYPE_NAMES[q.type] ?? q.type}`);
    if (q.type === "open_ended") {
      out.push(`  ${q.valid} written answers:`);
      (q.responses ?? []).forEach((r, i) => out.push(`  R${i + 1}: ${r}`));
    } else {
      for (const f of q.facts) out.push(`  - ${f}`);
      for (const h of q.highlights) out.push(`  - ${h}`);
    }
    out.push("");
  }

  out.push("=== COMPARISONS CALCULATED BY THE APP (counts/answered and % within each group) ===");
  for (const cmp of req.comparisons) {
    out.push(`[${cmp.id}] "${cmp.targetHeader}" — compared by "${cmp.groupHeader}"${cmp.chosen ? " — CHOSEN BY THE STUDENTS" : ""}`);
    for (const l of cmp.lines) out.push(`  ${l}`);
    out.push("");
  }
  out.push("Write the advice now, following the instructions.");
  return out.join("\n");
}
