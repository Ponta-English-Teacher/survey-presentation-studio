/**
 * "Develop Your Narration": the student writes their own idea about one
 * finding (English or Japanese); one AI request returns
 *   - feedback on the idea (is it supported by this finding?),
 *   - better English for the student's own idea,
 *   - a suggested narration for the slide that builds on the student's idea.
 * Sentences with numbers that are not in the finding are removed, never replaced.
 */
import type { AiRunContext } from "../ai-protection";
import { addTexts, checkClaims, emptyIndex, type EvidenceIndex } from "../presentation-coach/claims";
import { isDiscouraged } from "../presentation-coach/guard";
import type { AdviceFinding } from "./types";
import { isReasoningModel } from "./service";

export const MAX_NARRATION_COMMENT = 1500;
export const MAX_NARRATION_DRAFT = 3000;

export interface NarrationFindingContext {
  title: string;
  evidence: string[];
  facts: string[];
  meanings: string[];
  discussion: string[];
  written: { theme: string; count: number; total: number; quotes: string[] } | null;
}

export interface NarrationRequest {
  context: { topic: string; researchQuestion: string; hypothesis: string };
  finding: NarrationFindingContext;
  /** The student's own idea, in English or Japanese. */
  comment: string;
  /** The student's current (edited) narration, when asking for further feedback. */
  draft?: string;
}

export interface NarrationFeedback {
  source: "ai" | "mock";
  feedback: string;
  betterEnglish: string;
  narration: string;
  /** Sentences removed because their numbers were not in this finding. */
  removed: string[];
  generatedAt: string;
}

/** The student's work on one finding (kept in the session and in the saved project). */
export interface NarrationWork {
  comment: string;
  feedback: NarrationFeedback | null;
  narration: string;
}

export function findingContext(f: AdviceFinding): NarrationFindingContext {
  return {
    title: f.title,
    evidence: f.evidence,
    facts: f.whatWeCanSay.filter((s) => s.kind === "observation").map((s) => s.text),
    meanings: f.whatWeCanSay.filter((s) => s.kind === "interpretation").map((s) => s.text),
    discussion: f.discussion,
    written: f.written ? { theme: f.written.theme, count: f.written.count, total: f.written.total, quotes: f.written.quotes } : null,
  };
}

const strings = (x: unknown, max: number) => Array.isArray(x) && x.length <= max && x.every((s) => typeof s === "string" && s.length <= 1000);

export function isNarrationRequest(body: unknown): body is NarrationRequest {
  const b = body as NarrationRequest;
  if (!b || typeof b !== "object" || !b.context || !b.finding) return false;
  const f = b.finding;
  return (
    typeof b.comment === "string" &&
    b.comment.trim().length > 0 &&
    b.comment.length <= MAX_NARRATION_COMMENT &&
    (b.draft === undefined || (typeof b.draft === "string" && b.draft.length <= MAX_NARRATION_DRAFT)) &&
    typeof f.title === "string" &&
    strings(f.evidence, 12) &&
    strings(f.facts, 12) &&
    strings(f.meanings, 12) &&
    strings(f.discussion, 8) &&
    (f.written === null || (typeof f.written === "object" && strings(f.written.quotes, 8)))
  );
}

// ── Prompt ───────────────────────────────────────────────────────────────────

export const NARRATION_SYSTEM_PROMPT = `You are a warm, supportive English teacher at a Japanese university who knows this student's survey results well. The student is preparing what to say about ONE finding (one slide) in a short English presentation. They wrote their own idea, in English or Japanese, possibly with mistakes. Help them develop THEIR idea.

Return three parts:

1. feedback — "Feedback on your idea" (2–4 sentences, simple English, speak to the student as "you").
   - Judge whether the idea is reasonable given THIS finding's evidence, facts and meanings.
   - If it is reasonable, say so naturally (e.g. "Yes, you can say that." / "That's a good point.") and say briefly why, pointing to the evidence.
   - If it is partly or not supported (e.g. it claims something the survey did not measure, overgeneralises, or claims a cause), explain gently and concretely why, and suggest what they CAN say instead.
   - Be encouraging. Do not comment on grammar here.

2. betterEnglish — "Better English": the student's OWN idea in correct, natural spoken English suitable for a classroom presentation (usually 1–2 sentences).
   - Fix grammar, spelling, vocabulary and unnatural expressions. If they wrote Japanese, express their idea in natural English.
   - Keep their idea and voice. Do not add new ideas or numbers. If part of the idea is not supported by the data, phrase it in the closest accurate way (as you explained in the feedback).

3. narration — "Suggested narration": a short, coherent spoken narration (about 3–6 sentences, 60–120 words) the student could say while showing this slide.
   - Build it around the student's idea (use their Better English idea, usually near the start), then connect it with the most relevant one or two facts and a meaning from the finding.
   - Do not list all the numbers: use at most two or three numbers, copied exactly from the finding.
   - Spoken, natural, simple English (CEFR B1–B2). Say "our survey", "our respondents", "students in our survey".
   - Explanations are possibilities ("This suggests…", "One possible reason is…"), never causes. No statistics jargon, no warnings about sample size.
   - If the student gave a current draft, keep their own additions and wording where possible and improve it, rather than starting again.

ACCURACY: Only use numbers that appear in the finding below. Never invent numbers, groups or results.`;

export const NARRATION_SCHEMA = {
  type: "object",
  properties: { feedback: { type: "string" }, betterEnglish: { type: "string" }, narration: { type: "string" } },
  required: ["feedback", "betterEnglish", "narration"],
  additionalProperties: false,
} as const;

export function buildNarrationPrompt(req: NarrationRequest): string {
  const f = req.finding;
  const c = req.context;
  const list = (title: string, xs: string[]) => (xs.length ? [title, ...xs.map((x) => `- ${x}`)] : []);
  return [
    ...(c.topic ? [`Survey topic: ${c.topic}`] : []),
    ...(c.researchQuestion ? [`Research question: ${c.researchQuestion}`] : []),
    ...(c.hypothesis ? [`Hypothesis: ${c.hypothesis}`] : []),
    "",
    `FINDING (slide): ${f.title}`,
    ...list("Evidence:", f.evidence),
    ...(f.written ? [`Written answers: ${f.written.count} of ${f.written.total} mention "${f.written.theme}". Examples: ${f.written.quotes.map((q) => `"${q}"`).join(" ")}`] : []),
    ...list("Facts (what the data shows):", f.facts),
    ...list("Meanings (possible interpretations):", f.meanings),
    ...list("Possible discussion:", f.discussion),
    "",
    "STUDENT'S OWN IDEA:",
    req.comment.trim(),
    ...(req.draft?.trim() ? ["", "STUDENT'S CURRENT NARRATION DRAFT (they edited it; give feedback and improve it, keeping their additions):", req.draft.trim()] : []),
  ].join("\n");
}

// ── Checking ─────────────────────────────────────────────────────────────────

/** Numbers the narration may use: everything in the finding, plus what the student wrote. */
export function narrationEvidence(req: NarrationRequest): EvidenceIndex {
  const f = req.finding;
  const texts = [
    req.context.topic,
    req.context.researchQuestion,
    req.context.hypothesis,
    f.title,
    ...f.evidence,
    ...f.facts,
    ...f.meanings,
    ...f.discussion,
    ...(f.written ? [f.written.theme, ...f.written.quotes, `${f.written.count} of ${f.written.total}`] : []),
    req.comment,
    req.draft ?? "",
  ];
  const idx = addTexts(emptyIndex(), texts);
  // "13 of 20", "13/20": real counts with their denominators.
  for (const t of texts) {
    for (const m of (t ?? "").matchAll(/(\d+)\s*(?:of|out of|\/)\s*(\d+)/g)) {
      const count = Number(m[1]);
      const denom = Number(m[2]);
      idx.atoms.push({ labels: [], count, denom, percent: denom > 0 ? (count / denom) * 100 : undefined });
    }
  }
  if (f.written) idx.atoms.push({ labels: [], count: f.written.count, denom: f.written.total });
  return idx;
}

function sentences(text: string): string[] {
  // Split after sentence punctuation followed by a space (so "65.0%" stays whole).
  return text.split(/(?<=[.!?。！？]["”’)]?)\s+/).map((s) => s.trim()).filter(Boolean);
}

/** Keeps only sentences whose numbers are in the finding (and, for the narration, with a suitable tone). */
function keepSupported(text: string, idx: EvidenceIndex, removed: string[], tone: boolean): string {
  const kept = sentences(text.replace(/\s+/g, " ").trim()).filter((s) => {
    const bad = checkClaims(s, idx) !== null || (tone && isDiscouraged(s));
    if (bad) removed.push(s);
    return !bad;
  });
  return kept.join(" ");
}

export function validateNarration(
  raw: { feedback?: unknown; betterEnglish?: unknown; narration?: unknown },
  req: NarrationRequest,
  source: "ai" | "mock",
  now = new Date()
): NarrationFeedback {
  const idx = narrationEvidence(req);
  const removed: string[] = [];
  const text = (x: unknown) => (typeof x === "string" ? x.slice(0, 4000) : "");
  return {
    source,
    feedback: keepSupported(text(raw.feedback), idx, removed, false),
    betterEnglish: keepSupported(text(raw.betterEnglish), idx, removed, false),
    narration: keepSupported(text(raw.narration), idx, removed, true),
    removed,
    generatedAt: now.toISOString(),
  };
}

// ── Practice mode (free) ─────────────────────────────────────────────────────

export function mockNarration(req: NarrationRequest): { feedback: string; betterEnglish: string; narration: string } {
  const own = req.comment.replace(/\s+/g, " ").trim();
  const japanese = /[぀-ヿ㐀-鿿]/.test(own);
  const english = japanese ? "(Practice mode cannot translate Japanese. With the AI connected, your idea will appear here in natural English.)" : own.charAt(0).toUpperCase() + own.slice(1).replace(/([^.!?])$/, "$1.");
  const fact = req.finding.facts[0] ?? req.finding.evidence[0] ?? "";
  const meaning = req.finding.meanings[0] ?? "";
  return {
    feedback: "Practice mode — an example made without AI (no cost). With the AI connected, you will get real feedback on whether your idea fits this finding.",
    betterEnglish: english,
    narration: [req.draft?.trim() || (japanese ? "" : english), fact, meaning].filter(Boolean).join(" "),
  };
}

// ── AI call ──────────────────────────────────────────────────────────────────

export async function runNarration(req: NarrationRequest, ctx: AiRunContext & { now?: Date }): Promise<NarrationFeedback> {
  if (ctx.mode === "mock") return validateNarration(mockNarration(req), req, "mock", ctx.now);
  const model = ctx.model;
  const client = ctx.createClient();
  const response = await client.chat.completions.create({
    model,
    messages: [
      { role: "system", content: NARRATION_SYSTEM_PROMPT },
      { role: "user", content: buildNarrationPrompt(req) },
    ],
    response_format: { type: "json_schema", json_schema: { name: "narration_feedback", strict: true, schema: NARRATION_SCHEMA } },
    max_completion_tokens: ctx.maxOutputTokens,
    ...(isReasoningModel(model) ? { reasoning_effort: "medium" } : { temperature: 0.4 }),
  });
  const choice = response.choices[0] as { message: { content: string | null }; finish_reason?: string };
  if (!choice?.message.content) throw new Error("No response from AI.");
  if (choice.finish_reason === "length") throw new Error("The AI answer was cut off (output limit reached).");
  return validateNarration(JSON.parse(choice.message.content), req, "ai", ctx.now);
}
