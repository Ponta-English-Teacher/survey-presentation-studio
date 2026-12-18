/**
 * Presentation Studio: "Adjust narration level" (A2 / B1 / B2 / C1).
 *
 * One AI request for the whole deck, only when the student asks for it.
 * The AI may only change the wording. Each new narration is checked against
 * its own slide: every number must already be in that slide (title, bullets
 * or the current narration), and no cause/"proves"-style claim may be added.
 * A narration that fails the check is not used: the slide keeps its current one.
 */
import type { AiRunContext } from "../ai-protection";
import { isDiscouraged } from "../presentation-coach/guard";
import { isReasoningModel } from "../advice/service";
import { LEVELS, LIMITS, type Level } from "./deck";
import { isDuration, wordCount, type Duration, type SlideRole } from "./duration";

export interface LevelSlide {
  title: string;
  bullets: string[];
  narration: string;
  /** Group names in this slide's graph, to check numbers stay with their group. */
  groups?: string[];
  /** Fitting to a length only: what the slide does, its word target, and the next slide's title. */
  role?: SlideRole;
  target?: number;
  next?: string;
}

export interface LevelRequest {
  level: Level;
  slides: LevelSlide[];
  /**
   * Target length in minutes. When given, the narration of every slide is
   * written (or rewritten) to fit it, with transitions, instead of only being
   * reworded at the level.
   */
  duration?: Duration;
}

const ROLES: SlideRole[] = ["opening", "question", "finding", "conclusion", "other"];

export interface LevelResult {
  source: "ai" | "mock";
  level: Level;
  /** One per requested slide: the new narration, or the current one when it was kept. */
  narrations: string[];
  /** Slides (0-based, in the request) whose narration was kept, and why. */
  kept: { index: number; reason: string }[];
}

export const MAX_LEVEL_SLIDES = LIMITS.slides;

export function isLevelRequest(body: unknown): body is LevelRequest {
  const b = body as LevelRequest;
  return (
    !!b &&
    typeof b === "object" &&
    typeof b.level === "string" &&
    b.level in LEVELS &&
    Array.isArray(b.slides) &&
    b.slides.length > 0 &&
    b.slides.length <= MAX_LEVEL_SLIDES &&
    b.slides.every(
      (s) =>
        !!s &&
        typeof s.title === "string" &&
        s.title.length <= LIMITS.title &&
        typeof s.narration === "string" &&
        s.narration.length <= LIMITS.narration &&
        Array.isArray(s.bullets) &&
        s.bullets.length <= LIMITS.bullets &&
        s.bullets.every(
          (x) => typeof x === "string" && x.length <= LIMITS.bullet,
        ) &&
        (s.groups === undefined ||
          (Array.isArray(s.groups) &&
            s.groups.length <= 50 &&
            s.groups.every((x) => typeof x === "string" && x.length <= 500))) &&
        (s.role === undefined || ROLES.includes(s.role)) &&
        (s.target === undefined ||
          (Number.isInteger(s.target) && s.target >= 0 && s.target <= 1000)) &&
        (s.next === undefined ||
          (typeof s.next === "string" && s.next.length <= LIMITS.title)),
    ) &&
    (b.duration === undefined || isDuration(b.duration))
  );
}

const LEVEL_GUIDE: Record<Level, string> = {
  A2: "A2 (basic): short simple sentences (about 8–12 words), the most common everyday words, present and past simple, 'and', 'but', 'so'.",
  B1: "B1 (intermediate): clear sentences of moderate length, common words, simple linking words ('however', 'so', 'for example').",
  B2: "B2 (upper-intermediate): natural, fluent sentences with some variety, precise everyday academic words ('suggests', 'compared with', 'tend to').",
  C1: "C1 (advanced): varied, well-connected sentences and precise vocabulary, still clear and natural to say aloud.",
};

export const LEVEL_SYSTEM_PROMPT = `You are an English teacher helping university students in Japan present their survey results. Rewrite the spoken narration of each slide at the requested English level.

RULES (very important)
- Change only the wording and sentence structure. Keep exactly the same meaning, facts and ideas, in the same order.
- Keep every number exactly as written (e.g. "6 of 23 (26.1%)" stays "6 of 23 (26.1%)"). Do not round, remove, add or calculate numbers.
- Do not add any new facts, results, groups, reasons, explanations, opinions or conclusions. If the narration says "may" or "one possible reason", keep it as a possibility.
- Never say that one thing causes, leads to or proves another.

SIMPLER ENGLISH, SAME FINDINGS
Simplify the language, never the research findings. Every finding, comparison and limitation must still be there and mean exactly the same.
- Name the subject of every sentence: say who or what you mean ("students with personal contact", "the no-contact group", "personal contact"). Do not start a sentence with "This", "It", "They", "These", "That" or "Those" followed by a verb; repeat the noun instead.
  Bad: "This may be related to more positive attitudes."
  Good: "Personal contact may be related to more positive attitudes."
- Keep the relationship between the two things exactly as it is: which group, which answer, and which direction (more or less, higher or lower). It is a relationship in our survey, not a cause.
- Keep the degree of certainty. Words such as "may", "might", "tend to", "about" and "in our survey" stay. Do not make a claim stronger ("shows", "all", "always") or weaker.
- Keep each number in the same sentence as what it describes ("26.1% of students with current contact felt positive").
- Use short, natural spoken sentences for the level. You may split a long sentence, but each new sentence must still say who or what it is about.
- Keep the speaker's voice ("we", "our survey", "I think"). It is spoken English for a classroom presentation.
- Return one narration per slide, in the same order, the same number of items. If a narration is empty, return an empty string.`;

export const LEVEL_SCHEMA = {
  type: "object",
  properties: { narrations: { type: "array", items: { type: "string" } } },
  required: ["narrations"],
  additionalProperties: false,
} as const;

export function buildLevelPrompt(req: LevelRequest): string {
  return [
    `TARGET LEVEL: ${LEVEL_GUIDE[req.level]}`,
    "",
    ...req.slides.flatMap((s, i) => [
      `--- SLIDE ${i + 1}: ${s.title}`,
      ...(s.bullets.filter((b) => b.trim()).length
        ? [
            "On the slide:",
            ...s.bullets.filter((b) => b.trim()).map((b) => `- ${b}`),
          ]
        : []),
      "Narration:",
      s.narration.trim() || "(empty)",
      "",
    ]),
    `Return exactly ${req.slides.length} narrations.`,
  ].join("\n");
}

// ── Checking ─────────────────────────────────────────────────────────────────

/** Numbers in a text ("26.1%", "6", "1–2" → "1", "2"), comparable across texts. */
export function numbersIn(text: string): string[] {
  return (text.replace(/,(?=\d{3}\b)/g, "").match(/\d+(?:\.\d+)?/g) ?? []).map(
    (n) => String(Number(n)),
  );
}

/**
 * True when percentages (or group names) come in a different order: with the
 * same numbers present, that is how two groups' results get exchanged.
 */
export function movedNumbers(
  original: string,
  next: string,
  groups: string[] = [],
): boolean {
  const percents = (t: string) => (t.match(/\d+(?:\.\d+)?(?=%)/g) ?? []).map(Number);
  if (percents(original).join() !== percents(next).join()) return true;
  const names = [...groups]
    .filter((g) => /\p{L}/u.test(g))
    .sort((a, b) => b.length - a.length)
    .map((g) => g.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  if (!names.length) return false;
  const re = new RegExp(
    `(?<![\\p{L}\\p{N}])(?:${names.join("|")})(?![\\p{L}\\p{N}])|\\d+(?:\\.\\d+)?%`,
    "gu",
  );
  const before = original.match(re) ?? [];
  const after = next.match(re) ?? [];
  // Judged only when every name is still mentioned as often (otherwise it was reworded).
  return (
    [...before].sort().join() === [...after].sort().join() &&
    before.join() !== after.join()
  );
}

function sentences(text: string): string[] {
  return text
    .split(/(?<=[.!?]["”’)]?)\s+/)
    .map((s) => s.trim())
    .filter(Boolean);
}

/**
 * Sentences that start with a pronoun and a verb ("This may be related…",
 * "It is about…", "They felt…"), which leave the listener guessing who or what
 * is meant. "This suggests that <subject>…" introduces a full clause, so it is fine.
 */
const UNCLEAR_START =
  /^(this|it|they|these|that|those)\s+(is|are|was|were|may|might|can|could|will|would|seems?|looks?|has|have|had|felt|feel|tends?|shows?|means?|suggests?|indicates?)\b(?!\s+that\s+(?!is\b|are\b|was\b|were\b))/i;
export const unclearStarts = (text: string) =>
  sentences(text).filter((s) => UNCLEAR_START.test(s.replace(/^["“(]+/, "")))
    .length;

/** Why a new narration cannot be used for this slide, or null when it is fine. */
export function narrationProblem(
  original: LevelSlide,
  next: string,
): string | null {
  if (!next.trim())
    return original.narration.trim() ? "The new narration was empty." : null;
  if (next.length > LIMITS.narration) return "The new narration was too long.";
  const allowed = new Set(
    numbersIn(
      [original.title, ...original.bullets, original.narration].join(" "),
    ),
  );
  const extra = numbersIn(next).filter((n) => !allowed.has(n));
  if (extra.length)
    return `It contained numbers that are not on this slide (${[...new Set(extra)].join(", ")}).`;
  const had = new Set(numbersIn(original.narration));
  const now = new Set(numbersIn(next));
  const lost = [...had].filter((n) => !now.has(n));
  if (lost.length)
    return `It left out numbers from your narration (${lost.join(", ")}).`;
  if (movedNumbers(original.narration, next, original.groups))
    return "It moved percentages or group names, which could exchange results between groups.";
  if (unclearStarts(next) > unclearStarts(original.narration))
    return 'It used unclear words such as "this" or "they" instead of saying who or what is meant.';
  const addedTone = sentences(next).filter(isDiscouraged);
  if (addedTone.length && !sentences(original.narration).some(isDiscouraged))
    return "It added a claim about causes or proof.";
  return null;
}

export function validateLevel(
  raw: { narrations?: unknown },
  req: LevelRequest,
  source: "ai" | "mock",
): LevelResult {
  if (req.duration) return validateFit(raw, req, source);
  const got = Array.isArray(raw?.narrations) ? raw.narrations : [];
  const kept: LevelResult["kept"] = [];
  const narrations = req.slides.map((s, i) => {
    const next =
      typeof got[i] === "string"
        ? (got[i] as string).replace(/\s+\n/g, "\n").trim()
        : "";
    if (!s.narration.trim()) return s.narration;
    const problem =
      got.length !== req.slides.length
        ? "The AI did not return one narration per slide."
        : narrationProblem(s, next);
    if (problem) {
      kept.push({ index: i, reason: problem });
      return s.narration;
    }
    return next;
  });
  return { source, level: req.level, narrations, kept };
}

// ── Practice mode and the AI call ────────────────────────────────────────────

export function mockLevel(req: LevelRequest): { narrations: string[] } {
  // Practice mode never rewrites: it returns the narration unchanged (no cost).
  return { narrations: req.slides.map((s) => s.narration) };
}

export async function runLevel(
  req: LevelRequest,
  ctx: AiRunContext,
): Promise<LevelResult> {
  if (ctx.mode === "mock")
    return validateLevel(req.duration ? mockFit(req) : mockLevel(req), req, "mock");
  const model = ctx.model;
  const client = ctx.createClient();
  const response = await client.chat.completions.create({
    model,
    messages: [
      { role: "system", content: systemPromptFor(req) },
      { role: "user", content: userPromptFor(req) },
    ],
    response_format: {
      type: "json_schema",
      json_schema: {
        name: "narration_level",
        strict: true,
        schema: LEVEL_SCHEMA,
      },
    },
    max_completion_tokens: ctx.maxOutputTokens,
    ...(isReasoningModel(model)
      ? { reasoning_effort: "low" }
      : { temperature: 0.3 }),
  });
  const choice = response.choices[0] as {
    message: { content: string | null };
    finish_reason?: string;
  };
  if (!choice?.message.content) throw new Error("No response from AI.");
  if (choice.finish_reason === "length")
    throw new Error("The AI answer was cut off (output limit reached).");
  return validateLevel(JSON.parse(choice.message.content), req, "ai");
}

// ── Fitting the narration to a target length ────────────────────────────────

export const FIT_SYSTEM_PROMPT = `You are an English teacher helping university students in Japan give a short spoken presentation of their own survey results. Write the spoken narration for every slide so the whole talk fits the target length (about 100 words a minute) at the requested English level.

WHAT A GOOD NARRATION DOES
- Opening slide: greet the audience and say in one or two sentences what the survey is about.
- Research question slide: say the research question (and hypothesis, if there is one) and how many people answered.
- Finding slides: say what the graph shows using only the one to three most important numbers, then say what it may mean for the research question. Do not read out every statistic; the slide already shows them.
- Conclusion slide: answer the research question briefly from the findings and thank the audience.
- End every slide except the last with one short transition to the next slide (its title is given), e.g. "Next, let's look at how often students check AI answers."
- Each slide has a word target. Stay close to it (within about 15%). Shorter talks keep only the most meaningful point of each slide.

THE STUDENTS' OWN IDEAS
- The "Draft" is the students' narration or the AI advice. Keep its ideas, interpretations and the speaker's voice ("we", "our survey", "I think"); shorten or reorganise it to fit. Never add a new idea, reason, result or opinion that is not in the draft or on the slide.

NUMBERS (very important)
- Use only numbers that are on the slide or in the draft, exactly as written (e.g. "6 of 23 (26.1%)"). Do not round, calculate, combine or invent numbers.
- Keep each number in the same sentence as the group and answer it describes.
- Never say that one thing causes, leads to or proves another. Keep "may", "might", "tend to", "in our survey".

CLEAR SPOKEN ENGLISH
- Name the subject of every sentence ("students with personal contact", "first-year students"). Do not start a sentence with "This", "It", "They", "These", "That" or "Those" followed by a verb; repeat the noun instead.
- Short, natural sentences that are easy to say aloud at the level.
- Return one narration per slide, in the same order, the same number of items.`;

export function buildFitPrompt(req: LevelRequest): string {
  const total = req.slides.reduce((t, s) => t + (s.target ?? 0), 0);
  return [
    `TARGET LENGTH: about ${req.duration} minutes (about ${total} words in total).`,
    `TARGET LEVEL: ${LEVEL_GUIDE[req.level]}`,
    "",
    ...req.slides.flatMap((s, i) => [
      `--- SLIDE ${i + 1} (${s.role ?? "other"}, about ${s.target ?? 0} words): ${s.title}`,
      ...(s.bullets.filter((b) => b.trim()).length
        ? [
            "On the slide:",
            ...s.bullets.filter((b) => b.trim()).map((b) => `- ${b}`),
          ]
        : []),
      "Draft:",
      s.narration.trim() || "(none)",
      s.next ? `Next slide: ${s.next}` : "This is the last slide.",
      "",
    ]),
    `Return exactly ${req.slides.length} narrations.`,
  ].join("\n");
}

const systemPromptFor = (req: LevelRequest) =>
  req.duration ? FIT_SYSTEM_PROMPT : LEVEL_SYSTEM_PROMPT;
const userPromptFor = (req: LevelRequest) =>
  req.duration ? buildFitPrompt(req) : buildLevelPrompt(req);
export const promptLength = (req: LevelRequest) =>
  systemPromptFor(req).length + userPromptFor(req).length;

/**
 * Group–percentage pairs: in each sentence, every percentage goes with the
 * nearest group name ("50.0% of first-year students", "first-year students (50.0%)").
 */
function pairs(texts: string[], groups: string[]): Set<string> {
  const names = groups
    .filter((g) => /\p{L}/u.test(g))
    .sort((a, b) => b.length - a.length)
    .map((g) => g.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  const out = new Set<string>();
  if (!names.length) return out;
  const nameRe = new RegExp(`(?<![\\p{L}\\p{N}])(?:${names.join("|")})(?![\\p{L}\\p{N}])`, "gu");
  for (const t of texts)
    for (const sentence of sentences(t)) {
      const found = [...sentence.matchAll(nameRe)].map((m) => ({
        start: m.index!,
        end: m.index! + m[0].length,
        name: m[0],
      }));
      if (!found.length) continue;
      for (const m of sentence.matchAll(/\d+(?:\.\d+)?%/g)) {
        const [a, b] = [m.index!, m.index! + m[0].length];
        const gap = (f: (typeof found)[number]) => (f.end <= a ? a - f.end : f.start >= b ? f.start - b : 0);
        const owner = found.reduce((x, y) => (gap(y) < gap(x) ? y : x));
        out.add(`${owner.name}\u0000${Number(m[0].slice(0, -1))}`);
      }
    }
  return out;
}

/** Why a fitted narration cannot be used for this slide, or null when it is fine. */
export function fitProblem(original: LevelSlide, next: string): string | null {
  if (!next.trim()) return "The new narration was empty.";
  if (next.length > LIMITS.narration) return "The new narration was too long.";
  const source = [original.title, ...original.bullets, original.narration];
  const allowed = new Set(numbersIn([...source, original.next ?? ""].join(" ")));
  const extra = numbersIn(next).filter((n) => !allowed.has(n));
  if (extra.length)
    return `It contained numbers that are not on this slide (${[...new Set(extra)].join(", ")}).`;
  // A percentage said with a group name must belong to that group on the slide.
  const groups = original.groups ?? [];
  const known = pairs(source, groups);
  const said = [...pairs([next], groups)];
  if (known.size && said.some((p) => !known.has(p))) {
    // Only when the group's own numbers are known (a group mentioned with another group's number).
    const named = new Set([...known].map((k) => k.split("\u0000")[0]));
    if (said.some((p) => named.has(p.split("\u0000")[0]) && !known.has(p)))
      return "It put a percentage with a different group than on the slide.";
  }
  if (unclearStarts(next) > unclearStarts(original.narration))
    return 'It used unclear words such as "this" or "they" instead of saying who or what is meant.';
  const addedTone = sentences(next).filter(isDiscouraged);
  if (addedTone.length && !sentences(original.narration).some(isDiscouraged))
    return "It added a claim about causes or proof.";
  return null;
}

function validateFit(
  raw: { narrations?: unknown },
  req: LevelRequest,
  source: "ai" | "mock",
): LevelResult {
  const got = Array.isArray(raw?.narrations) ? raw.narrations : [];
  const kept: LevelResult["kept"] = [];
  const narrations = req.slides.map((s, i) => {
    const next =
      typeof got[i] === "string"
        ? (got[i] as string).replace(/\s+\n/g, "\n").trim()
        : "";
    const problem =
      got.length !== req.slides.length
        ? "The AI did not return one narration per slide."
        : fitProblem(s, next);
    if (problem) {
      kept.push({ index: i, reason: problem });
      return s.narration;
    }
    return next;
  });
  return { source, level: req.level, narrations, kept };
}

/**
 * Practice mode (no AI, no cost): a simple fit. Long narrations keep their
 * first sentences up to the word target, empty slides get a plain sentence
 * from the slide, and each slide ends with a transition to the next one.
 */
export function mockFit(req: LevelRequest): { narrations: string[] } {
  return {
    narrations: req.slides.map((s) => {
      const target = s.target ?? 80;
      const parts: string[] = [];
      let words = 0;
      for (const sentence of sentences(s.narration)) {
        const w = wordCount(sentence);
        if (parts.length && words + w > target) break;
        parts.push(sentence);
        words += w;
      }
      if (!parts.length) {
        const title = s.title.trim().replace(/[.。?!？]+$/, "");
        const first = s.bullets.find((b) => b.trim())?.trim().replace(/[.。]+$/, "");
        if (s.role === "opening")
          parts.push(`Hello, everyone. Today we will talk about our survey: ${title}.`);
        else if (s.role === "conclusion")
          parts.push(`To conclude, ${first ? `${first.charAt(0).toLowerCase()}${first.slice(1)}` : title}. Thank you for listening.`);
        else {
          if (title) parts.push(`Let's look at ${title}.`);
          if (first) parts.push(/[?!]$/.test(first) ? first : `${first}.`);
        }
      }
      if (s.next?.trim())
        parts.push(`Next, let's look at ${s.next.trim().replace(/[.。]+$/, "")}.`);
      return parts.join(" ");
    }),
  };
}
