/**
 * Presentation Studio: Japanese slide text, graph labels, Japanese narration
 * and furigana, all in ONE AI request per button press. Nothing here analyses
 * data: the AI only rewords what the app already calculated, and every number
 * is filled in by the app (see tokens.ts).
 */
import type { AiRunContext } from "../ai-protection";
import { isReasoningModel } from "../advice/service";
import { LIMITS, LEVELS, type Level } from "./deck";
import { annotate, readingsOf, type Reading, type Segment } from "./furigana";
import { fixedLabel } from "./graphLabels";
import { PRACTICE_MARK } from "./language";
import { protect, translationProblem, type Template } from "./tokens";

export interface TranslateRequest {
  jaLevel: Level;
  furigana: boolean;
  /** English slide text. */
  texts: string[];
  /** English graph labels. */
  labels: string[];
  /** Group names used in the graphs, with their Japanese when already known. */
  groups: { en: string; ja: string }[];
  /** English narration to say in Japanese. */
  narrations: { id: string; text: string }[];
  /** Existing Japanese narration that only needs readings. */
  annotate: { id: string; text: string }[];
}

export interface TranslateResult {
  source: "ai" | "mock";
  jaLevel: Level;
  texts: { en: string; ja: string }[];
  labels: { en: string; ja: string }[];
  narrations: { id: string; src: string; text: string; readings: Reading[] | null }[];
  annotations: { id: string; text: string; readings: Reading[] }[];
  /** Everything that was asked for and could not be used. */
  problems: { what: string; reason: string }[];
}

const isList = (x: unknown, max: number, ok: (v: unknown) => boolean): boolean => Array.isArray(x) && x.length <= max && x.every(ok);
const isText = (max: number) => (v: unknown) => typeof v === "string" && v.length <= max;
const isItem = (max: number) => (v: unknown) => !!v && typeof v === "object" && isText(100)((v as { id?: unknown }).id) && isText(max)((v as { text?: unknown }).text);

export function isTranslateRequest(body: unknown): body is TranslateRequest {
  const b = body as TranslateRequest;
  return (
    !!b &&
    typeof b === "object" &&
    typeof b.jaLevel === "string" &&
    Object.hasOwn(LEVELS, b.jaLevel) &&
    typeof b.furigana === "boolean" &&
    isList(b.texts, LIMITS.slides * (LIMITS.bullets + 2), isText(LIMITS.bullet)) &&
    isList(b.labels, 500, isText(500)) &&
    isList(b.groups, 200, (g) => !!g && isText(500)((g as { en?: unknown }).en) && isText(500)((g as { ja?: unknown }).ja)) &&
    isList(b.narrations, LIMITS.slides, isItem(LIMITS.narration)) &&
    isList(b.annotate, LIMITS.slides, isItem(LIMITS.narration * 2)) &&
    b.texts.length + b.labels.length + b.narrations.length + b.annotate.length > 0
  );
}

/**
 * Sentences of an English narration. Survey questions are often quoted inside
 * them ("… English? (1–5)" differs …), so a break inside quotation marks, or
 * before a bracket or a small letter, does not end the sentence.
 */
export function sentencesOf(text: string): string[] {
  const out: string[] = [];
  let open = false;
  for (const part of text.split(/(?<=[.!?]["”’)]?)\s+|(?<=[。！？])\s*/).map((s) => s.trim()).filter(Boolean)) {
    if (out.length && (open || /^[a-z(（–-]/.test(part))) out[out.length - 1] += ` ${part}`;
    else out.push(part);
    const whole = out[out.length - 1];
    open = (whole.match(/"/g)?.length ?? 0) % 2 === 1 || (whole.match(/“/g)?.length ?? 0) > (whole.match(/”/g)?.length ?? 0);
  }
  return out;
}

interface Prepared {
  texts: Template[];
  narrations: Template[][];
}

export function prepare(req: TranslateRequest): Prepared {
  const groups = req.groups.map((g) => g.en);
  return {
    texts: req.texts.map((t) => protect(t, groups)),
    narrations: req.narrations.map((n) => sentencesOf(n.text).map((s) => protect(s, groups))),
  };
}

const LEVEL_GUIDE_JA: Record<Level, string> = {
  A2: "A2: basic vocabulary and grammar, short straightforward sentences (です・ます), simple connections between ideas, no unnecessary technical words.",
  B1: "B1: clear, connected sentences, common expressions for describing research findings, straightforward comparisons and explanations, natural accessible university presentation Japanese.",
  B2: "B2: more developed explanations and comparisons, appropriate academic vocabulary, clear descriptions of relationships and implications, cautious interpretation.",
  C1: "C1: natural, sophisticated academic presentation Japanese with precise vocabulary, nuance and flexible structures. It is still spoken aloud, not a written article.",
};

export const TRANSLATE_SYSTEM_PROMPT = `You translate a university students' survey presentation from English into Japanese. The students are Japanese and Canadian and will learn from each other's language.

RULES (very important)
- Translate only. Keep exactly the same meaning, findings, comparisons, qualifications and degree of certainty. Add nothing: no new findings, reasons, causes, conclusions or numbers. "may", "might", "suggests", "tend to" must stay equally careful in Japanese. A relationship is not a cause.
- Markers like ⟦1⟧ stand for numbers and group names that the app fills in. Copy every marker exactly once, in the SAME ORDER as in the English (arrange the Japanese sentence so the order is kept). Never write the number yourself, never add 人 or % next to a marker that is already complete, and use no other digits (write 五段階 in kanji).
- The marker list says what each marker is. Use it only to write a natural sentence around it.
- "texts": slide titles and bullet points in natural Japanese for a university research presentation (concise, である or noun style is fine).
- "labels": short graph labels (questions, answers, groups). Different labels must get different Japanese. Keep product names such as ChatGPT.
- "narrations": spoken Japanese at the requested level. Return exactly one item per English sentence, in order (an item may be two short Japanese sentences). The level changes only the wording, never the content.
- "readings" (only when furigana is requested): every word containing kanji, in the order it appears, once for EACH occurrence. "w" is the word exactly as written and "r" its full reading in hiragana for this context. Include the whole word with okurigana and conjugation: 持っている/もっている, 考えます/かんがえます, 明らか/あきらか, 取り組む/とりくむ. Never 持/も followed by っている. Readings for ⟦markers⟧ are not needed.
- When furigana is not requested, return empty readings arrays.
- Return every item with the same "i" as in the request.`;

const PAIRS = { type: "array", items: { type: "object", properties: { w: { type: "string" }, r: { type: "string" } }, required: ["w", "r"], additionalProperties: false } } as const;
const list = (props: Record<string, unknown>) => ({ type: "array", items: { type: "object", properties: { i: { type: "integer" }, ...props }, required: ["i", ...Object.keys(props)], additionalProperties: false } });

export const TRANSLATE_SCHEMA = {
  type: "object",
  properties: {
    texts: list({ ja: { type: "string" } }),
    labels: list({ ja: { type: "string" }, readings: PAIRS }),
    groupReadings: list({ readings: PAIRS }),
    narrations: list({ sentences: { type: "array", items: { type: "object", properties: { ja: { type: "string" }, readings: PAIRS }, required: ["ja", "readings"], additionalProperties: false } } }),
    annotations: list({ readings: PAIRS }),
  },
  required: ["texts", "labels", "groupReadings", "narrations", "annotations"],
  additionalProperties: false,
} as const;

export function buildTranslatePrompt(req: TranslateRequest, p: Prepared = prepare(req)): string {
  const item = (t: Template) => ({ en: t.text, ...(t.tokens.length ? { markers: t.tokens.map((k, i) => `⟦${i + 1}⟧=${k.en}`) } : {}) });
  return [
    `JAPANESE NARRATION LEVEL: ${LEVEL_GUIDE_JA[req.jaLevel]}`,
    `FURIGANA REQUESTED: ${req.furigana ? "yes" : "no"}`,
    JSON.stringify({
      texts: p.texts.map((t, i) => ({ i, ...item(t) })),
      labels: req.labels.map((en, i) => ({ i, en })),
      groupReadings: req.furigana ? req.groups.flatMap((g, i) => (g.ja ? [{ i, ja: g.ja }] : [])) : [],
      narrations: p.narrations.map((s, i) => ({ i, sentences: s.map(item) })),
      annotations: req.annotate.map((a, i) => ({ i, ja: a.text })),
    }),
  ].join("\n\n");
}

// ── Checking the answer ──────────────────────────────────────────────────────

type Pairs = { w: string; r: string }[];
export interface RawTranslation {
  texts?: { i: number; ja: string }[];
  labels?: { i: number; ja: string; readings?: Pairs }[];
  groupReadings?: { i: number; readings?: Pairs }[];
  narrations?: { i: number; sentences?: { ja: string; readings?: Pairs }[] }[];
  annotations?: { i: number; readings?: Pairs }[];
}

const byIndex = <T extends { i: number }>(x: T[] | undefined) => new Map((Array.isArray(x) ? x : []).map((v) => [v?.i, v]));
const toReadings = (p: Pairs | undefined): Reading[] => (Array.isArray(p) ? p.map((x) => [String(x?.w ?? ""), String(x?.r ?? "")]) : []);
const digits = (s: string) => (s.normalize("NFKC").match(/\d+(?:\.\d+)?/g) ?? []).join(",");

interface GroupJa {
  ja: string;
  readings: Reading[];
}

/** Puts the app's numbers and group names back, with their readings. */
function render(template: Template, ja: string, readings: Reading[] | null, groups: Map<string, GroupJa>): { text: string; readings: Reading[] | null; problem?: string } {
  const value = (i: number) => {
    const t = template.tokens[i - 1];
    if (t.kind !== "group") return { ja: t.ja, readings: t.readings };
    return groups.get(t.en) ?? { ja: t.en, readings: [] };
  };
  const fill = (s: string) => s.replace(/⟦(\d+)⟧/g, (_, i) => value(Number(i)).ja);
  const text = fill(ja);
  if (!readings) return { text, readings: null };
  const marked = annotate(ja, readings);
  if (!marked.segments) return { text, readings: null, problem: marked.problem };
  const all = marked.segments.flatMap((s: Segment): Reading[] => (s.r ? [[s.t, s.r]] : [...s.t.matchAll(/⟦(\d+)⟧/g)].flatMap((m) => value(Number(m[1])).readings)));
  const final = annotate(text, all);
  return final.segments ? { text, readings: readingsOf(final.segments) } : { text, readings: null, problem: final.problem };
}

export function validateTranslation(raw: RawTranslation, req: TranslateRequest, source: "ai" | "mock"): TranslateResult {
  const p = prepare(req);
  const strict = source === "ai";
  const out: TranslateResult = { source, jaLevel: req.jaLevel, texts: [], labels: [], narrations: [], annotations: [], problems: [] };
  const problem = (what: string, reason: string) => out.problems.push({ what, reason });
  const short = (s: string) => `"${s.length > 40 ? `${s.slice(0, 40)}…` : s}"`;

  const labels = byIndex(raw.labels);
  const groups = new Map<string, GroupJa>();
  const groupReadings = byIndex(raw.groupReadings);
  req.groups.forEach((g, i) => {
    const fixed = fixedLabel(g.en);
    if (fixed) groups.set(g.en, fixed);
    else if (g.ja) groups.set(g.en, { ja: g.ja, readings: toReadings(groupReadings.get(i)?.readings) });
  });
  req.labels.forEach((en, i) => {
    const got = labels.get(i);
    const ja = typeof got?.ja === "string" ? got.ja.trim() : "";
    if (!ja) return problem(`Graph label ${short(en)}`, "No Japanese was returned.");
    if (digits(ja) !== digits(en) || ja.length > 500) return problem(`Graph label ${short(en)}`, "Its numbers changed.");
    out.labels.push({ en, ja });
    if (req.groups.some((g) => g.en === en && !g.ja)) groups.set(en, { ja, readings: toReadings(got!.readings) });
  });

  const texts = byIndex(raw.texts);
  req.texts.forEach((en, i) => {
    const got = texts.get(i);
    const ja = typeof got?.ja === "string" ? got.ja.trim() : "";
    const why = translationProblem(en, p.texts[i], ja, strict);
    if (why) return problem(`Slide text ${short(en)}`, why);
    out.texts.push({ en, ja: render(p.texts[i], ja, null, groups).text });
  });

  const narrations = byIndex(raw.narrations);
  req.narrations.forEach((n, i) => {
    const what = `Narration ${short(n.text)}`;
    const english = sentencesOf(n.text);
    const got = narrations.get(i)?.sentences;
    if (!Array.isArray(got) || got.length !== english.length) return problem(what, "Some sentences were missing or added.");
    let text = "";
    let readings: Reading[] | null = req.furigana ? [] : null;
    let furiganaProblem = "";
    for (let s = 0; s < english.length; s++) {
      const template = p.narrations[i][s];
      const ja = typeof got[s]?.ja === "string" ? got[s].ja.trim() : "";
      const why = translationProblem(english[s], template, ja, strict);
      if (why) return problem(what, why);
      const done = render(template, ja, req.furigana ? toReadings(got[s].readings) : null, groups);
      text += done.text;
      if (done.problem) furiganaProblem = done.problem;
      readings = readings && done.readings ? [...readings, ...done.readings] : null;
    }
    if (readings && !annotate(text, readings).segments) readings = null;
    if (req.furigana && !readings) problem(`Furigana for ${short(n.text)}`, furiganaProblem || "The readings were incomplete.");
    out.narrations.push({ id: n.id, src: n.text, text, readings });
  });

  const annotations = byIndex(raw.annotations);
  req.annotate.forEach((a, i) => {
    const marked = annotate(a.text, toReadings(annotations.get(i)?.readings));
    if (!marked.segments) return problem(`Furigana for ${short(a.text)}`, marked.problem!);
    out.annotations.push({ id: a.id, text: a.text, readings: readingsOf(marked.segments) });
  });
  return out;
}

// ── Practice mode and the AI call ────────────────────────────────────────────

/** Practice mode never translates: it returns marked placeholders so layouts and exports can be tried (no cost). */
export function mockTranslation(req: TranslateRequest): RawTranslation {
  const p = prepare(req);
  const practice = (s: string) => [...s.matchAll(/練習/g)].map(() => ({ w: "練習", r: "れんしゅう" }));
  return {
    texts: p.texts.map((t, i) => ({ i, ja: `${PRACTICE_MARK}${t.text}` })),
    labels: req.labels.map((en, i) => ({ i, ja: `${PRACTICE_MARK}${en}`, readings: practice(PRACTICE_MARK) })),
    groupReadings: req.groups.map((g, i) => ({ i, readings: practice(g.ja) })),
    narrations: p.narrations.map((s, i) => ({ i, sentences: s.map((t) => ({ ja: `${PRACTICE_MARK}${t.text}`, readings: practice(PRACTICE_MARK) })) })),
    annotations: req.annotate.map((a, i) => ({ i, readings: practice(a.text) })),
  };
}

export async function runTranslate(req: TranslateRequest, ctx: AiRunContext): Promise<TranslateResult> {
  if (ctx.mode === "mock") return validateTranslation(mockTranslation(req), req, "mock");
  const model = ctx.model;
  const response = await ctx.createClient().chat.completions.create({
    model,
    messages: [
      { role: "system", content: TRANSLATE_SYSTEM_PROMPT },
      { role: "user", content: buildTranslatePrompt(req) },
    ],
    response_format: { type: "json_schema", json_schema: { name: "presentation_japanese", strict: true, schema: TRANSLATE_SCHEMA } },
    max_completion_tokens: ctx.maxOutputTokens,
    ...(isReasoningModel(model) ? { reasoning_effort: "low" } : { temperature: 0.3 }),
  });
  const choice = response.choices[0] as { message: { content: string | null }; finish_reason?: string };
  if (!choice?.message.content) throw new Error("No response from AI.");
  if (choice.finish_reason === "length") throw new Error("The AI answer was cut off (output limit reached).");
  return validateTranslation(JSON.parse(choice.message.content) as RawTranslation, req, "ai");
}
