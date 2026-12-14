/**
 * "Help Me Express This in English".
 *
 * The student writes their OWN comment (English or Japanese). The AI only
 * helps them say the same idea in natural classroom English. It must not add
 * new arguments, interpretations or numbers, and it must keep personal
 * opinion clearly marked as opinion. The student accepts, edits or rejects.
 */
import { addTexts, checkClaims, emptyIndex } from "../presentation-coach/claims";
import type { RunOptions } from "../presentation-coach/service";
import { isMockMode, modelFor, shortAnswerParams } from "../presentation-coach/service";

export const MAX_COMMENT_CHARS = 1000;

export interface ExpressRequest {
  /** The student's comment, in English or Japanese. */
  text: string;
  /** Slide title, for context only. */
  slideTitle: string;
  /** The verified facts on this slide (numbers the student may refer to). */
  facts: string[];
}

export interface ExpressResult {
  source: "mock" | "ai";
  /** Suggested English, or null when no suggestion could be made. */
  suggestion: string | null;
  /** A short, friendly note for the student. */
  note: string;
  /** True when the suggestion marks the comment as the student's opinion. */
  opinionMarked: boolean;
}

export function isExpressRequest(body: unknown): body is ExpressRequest {
  const b = body as ExpressRequest;
  return (
    !!b &&
    typeof b.text === "string" &&
    b.text.trim().length > 0 &&
    b.text.length <= MAX_COMMENT_CHARS &&
    typeof b.slideTitle === "string" &&
    Array.isArray(b.facts) &&
    b.facts.every((f) => typeof f === "string")
  );
}

export const JAPANESE = /[぀-ヿ㐀-鿿ｦ-ﾟ]/;

/** Phrases that show a sentence is the speaker's own view, not a survey finding. */
const OPINION = /\b(I|we)\s+(think|feel|believe|guess|expected|was surprised|were surprised|would like|want|wonder|found it|imagine)\b|\bin my (opinion|view)\b|\bpersonally\b|\bfor me\b|\bin our (opinion|view)\b|\bI'm\b|\bI am\b|\bmy\b/i;

export function marksOpinion(text: string): boolean {
  return OPINION.test(text);
}

// ── Mock (free, deterministic) ────────────────────────────────────────────────

/** Small, safe English corrections that never change the idea. */
export function tidyEnglish(text: string): string {
  let t = text.replace(/\s+/g, " ").trim();
  t = t.replace(/\bi\b/g, "I").replace(/\bim\b/gi, "I'm").replace(/\bdont\b/gi, "don't").replace(/\bdoesnt\b/gi, "doesn't");
  t = t.replace(/\s+([,.!?])/g, "$1");
  if (!/[.!?]$/.test(t)) t += ".";
  return t.charAt(0).toUpperCase() + t.slice(1);
}

export function mockExpress(req: ExpressRequest): ExpressResult {
  const text = req.text.trim();
  if (JAPANESE.test(text)) {
    return {
      source: "mock",
      suggestion: null,
      note: "Practice mode cannot translate Japanese. When the AI is connected, this button will suggest natural English for your idea. You can also try writing it in simple English first.",
      opinionMarked: false,
    };
  }
  let suggestion = tidyEnglish(text);
  const added = !marksOpinion(suggestion);
  if (added) suggestion = `I think ${suggestion.charAt(0).toLowerCase()}${suggestion.slice(1)}`;
  return {
    source: "mock",
    suggestion,
    note: `Practice mode: only small corrections were made${
      added ? ", and “I think” was added to show this is your own opinion" : ""
    }. With the AI connected, you will get more natural English.`,
    opinionMarked: true,
  };
}

// ── AI ────────────────────────────────────────────────────────────────────────

export const EXPRESS_SYSTEM_PROMPT = `You help a university student say THEIR OWN comment in natural English for a short classroom presentation about their survey.

The student wrote the comment in English or Japanese. Rewrite it in clear, natural, simple English (1–3 sentences).

STRICT RULES
- Keep the student's idea exactly. Do not add new reasons, arguments, examples, interpretations or conclusions. Do not remove their main point.
- Do not add numbers. Use only numbers the student wrote.
- Make clear that it is the student's own opinion or feeling (e.g. "I think …", "I was surprised that …", "In my opinion, …"), so it is not confused with a survey finding.
- If the comment is already good English, change as little as possible.
- If the comment is unclear, keep the most likely meaning and say so briefly in the note.
- Never write a new comment for the student.

OUTPUT: english (the suggested English) and note (one short, friendly sentence about what you changed, in simple English).`;

export const EXPRESS_SCHEMA = {
  type: "object",
  properties: { english: { type: "string" }, note: { type: "string" } },
  required: ["english", "note"],
  additionalProperties: false,
} as const;

export function buildExpressPrompt(req: ExpressRequest): string {
  return [
    `Slide: ${req.slideTitle}`,
    "Survey facts on this slide (for context only — do not add them):",
    ...req.facts.slice(0, 20).map((f) => `- ${f}`),
    "",
    "Student's comment:",
    req.text.trim(),
  ].join("\n");
}

/**
 * Checks an AI suggestion: no new numbers, no much longer text (which would
 * mean new ideas were added). Returns the reason it was refused, or null.
 */
export function checkSuggestion(suggestion: string, req: ExpressRequest): "empty" | "too_long" | "new_number" | null {
  const s = suggestion.trim();
  if (!s) return "empty";
  if (s.length > Math.max(240, req.text.trim().length * 3)) return "too_long";
  // Only numbers the student wrote (or that are on the slide) may appear.
  if (checkClaims(s, addTexts(emptyIndex(), [req.text, ...req.facts]))) return "new_number";
  return null;
}

export const EXPRESS_MAX_OUTPUT_TOKENS = 400;

export async function runExpress(req: ExpressRequest, opts: RunOptions): Promise<ExpressResult> {
  if (isMockMode(opts.env)) return mockExpress(req);
  const client = opts.createClient();
  const model = opts.model ?? modelFor(opts.env);
  const response = await client.chat.completions.create({
    model,
    ...shortAnswerParams(model, 0.2),
    max_completion_tokens: opts.maxOutputTokens ?? EXPRESS_MAX_OUTPUT_TOKENS,
    messages: [
      { role: "system", content: EXPRESS_SYSTEM_PROMPT },
      { role: "user", content: buildExpressPrompt(req) },
    ],
    response_format: { type: "json_schema", json_schema: { name: "express_comment", strict: true, schema: EXPRESS_SCHEMA } },
  });
  const content = response.choices[0]?.message.content;
  if (!content) throw new Error("No response from AI.");
  const raw = JSON.parse(content) as { english?: string; note?: string };
  const english = (raw.english ?? "").replace(/\s+/g, " ").trim();
  const problem = checkSuggestion(english, req);
  if (problem) {
    return {
      source: "ai",
      suggestion: null,
      note:
        problem === "new_number"
          ? "The suggestion added a number you did not write, so it was not shown. Please try again."
          : "The suggestion changed your comment too much, so it was not shown. Please try again.",
      opinionMarked: false,
    };
  }
  return { source: "ai", suggestion: english, note: (raw.note ?? "").trim(), opinionMarked: marksOpinion(english) };
}
