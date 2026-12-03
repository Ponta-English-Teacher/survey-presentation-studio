/**
 * Small wording helpers for natural, presentation-friendly English.
 */
import { num } from "../explorer/findings";
import type { CoachContext } from "./types";

/** "70.0" → "70%", "57.142" → "57.1%". Same rounding as the engine facts. */
export function spokenPct(percent: number): string {
  const r = Math.round(percent * 10) / 10;
  return Number.isInteger(r) ? `${r}%` : `${r.toFixed(1)}%`;
}

export function spokenNum(value: number): string {
  return num(value);
}

export function q(label: string): string {
  return `"${label}"`;
}

export function joinAnd(items: string[]): string {
  if (items.length <= 1) return items.join("");
  if (items.length === 2) return `${items[0]} and ${items[1]}`;
  return `${items.slice(0, -1).join(", ")} and ${items[items.length - 1]}`;
}

const GENDER_WORDS = /^(male|female|man|men|woman|women|boy|girl|non-?binary|other)$/i;
const YEAR_LIKE = /^(\d+(st|nd|rd|th)?\s*(year|grade)|first|second|third|fourth|freshm[ae]n|sophomores?|juniors?|seniors?)/i;

/**
 * How to name a group in a sentence:
 *   "Male" (gender question)  → "male respondents"
 *   "2nd year"                → "2nd year respondents"
 *   "Yes" (job question)      → `respondents who answered "Yes"`
 */
export function groupPhrase(label: string): string {
  if (GENDER_WORDS.test(label.trim())) return `${label.trim().toLowerCase()} respondents`;
  if (YEAR_LIKE.test(label.trim())) return `${label.trim()} respondents`;
  return `respondents who answered ${q(label)}`;
}

// ── Relevance to the research question ────────────────────────────────────────

const STOP = new Set(
  "about above after again also among another answer answers anyone because been before being between both could does doing during each every from have having here into just like many more most much other over same should some such than that their them then there these they this those through very what when where which while with would your yours yourself students student survey respondents people think thing things often really".split(
    " "
  )
);

function stem(w: string): string {
  return w.replace(/(ings?|ed|es|s)$/u, "");
}

export function keywords(text: string): Set<string> {
  const out = new Set<string>();
  for (const raw of text.toLowerCase().match(/[a-z][a-z'-]{2,}/g) ?? []) {
    const w = raw.replace(/'s$/, "");
    if (w.length < 4 || STOP.has(w)) continue;
    out.add(stem(w));
  }
  return out;
}

export function contextKeywords(ctx: CoachContext): Set<string> {
  return keywords(`${ctx.topic} ${ctx.researchQuestion} ${ctx.hypothesis}`);
}

/** Number of research-question keywords that appear in the given texts. */
export function relevance(texts: string[], ctxWords: Set<string>): number {
  if (ctxWords.size === 0) return 0;
  const words = keywords(texts.join(" "));
  let n = 0;
  for (const w of words) if (ctxWords.has(w)) n++;
  return n;
}

/** Questions that describe who the respondents are (background information). */
export const PROFILE_HEADER =
  /\b(gender|sex|age|year|grade|faculty|major|department|nationality|hometown|where do you live|living|part[-\s]?time|job|club|course|school)\b/i;
