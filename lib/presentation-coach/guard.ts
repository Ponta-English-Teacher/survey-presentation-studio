/**
 * Checks on coach sentences before a student sees them.
 *
 *  - Grounding: every numerical claim must match the evidence it is about,
 *    with the right denominator, answer and group (see claims.ts). A sentence
 *    with an unsupported number is removed, never "corrected".
 *  - Tone: sentences that discourage students with statistical caveats
 *    (significance, p-values, "too small to conclude", …) or that claim proof /
 *    causation are removed. Possible explanations ("One possible explanation
 *    is that …") are welcome.
 */

import { checkClaims, type ClaimProblem, type EvidenceIndex } from "./claims";

const NUMBER_RE = /\d+(?:[.,]\d+)*/g;

/** Numbers that appear in a text ("¥10,000" → 10000, "57.1%" → 57.1). */
export function numbersIn(text: string): number[] {
  const out: number[] = [];
  for (const m of text.match(NUMBER_RE) ?? []) {
    // "10,000" is ten thousand; "1,5" is not a format we produce, treat comma as a thousands separator.
    const v = Number(m.replace(/,/g, ""));
    if (Number.isFinite(v)) out.push(v);
  }
  return out;
}

/** Language that discourages students or overclaims. Matched case-insensitively. */
export const DISCOURAGED_PATTERNS: RegExp[] = [
  /statistical(ly)?\s+significan/i,
  /\bsignificance\b/i,
  /\bp\s*-?\s*values?\b/i,
  /\bp\s*[<>=]\s*0?\.\d/i,
  /\bsample\s+(size\s+)?(is|was)\s+(too\s+)?(small|limited)/i,
  /\bsmall\s+sample/i,
  /\btoo\s+small\b/i,
  /\b(can(no|')t|cannot)\s+(draw|make|reach)\s+(any\s+)?(meaningful\s+|firm\s+|reliable\s+)?conclusions?/i,
  /\bnot\s+(be\s+)?(statistically\s+)?(meaningful|reliable|representative)/i,
  /\b(cannot|can't|not)\s+be\s+generali[sz]ed/i,
  /\blimitations?\b/i,
  /\bcorrelation\s+coefficient|chi[-\s]?square|t[-\s]?test|regression\b/i,
  /\bprove[sd]?\b|\bproof\b/i,
  /\b(causes?|caused)\b/i,
  /\bleads?\s+to\b/i,
];

/** Removes quoted text (question wording, answer labels, student comments) before the tone check. */
function withoutQuotes(text: string): string {
  return text.replace(/"[^"]*"|“[^”]*”/g, '""');
}

export function isDiscouraged(text: string): boolean {
  const t = withoutQuotes(text);
  return DISCOURAGED_PATTERNS.some((re) => re.test(t));
}

export interface GuardResult {
  ok: boolean;
  reason?: "empty" | "tone" | ClaimProblem;
}

/** Checks one sentence against its evidence. */
export function checkStatement(text: string, evidence: EvidenceIndex): GuardResult {
  const t = text.trim();
  if (!t) return { ok: false, reason: "empty" };
  if (isDiscouraged(t)) return { ok: false, reason: "tone" };
  const problem = checkClaims(t, evidence);
  if (problem) return { ok: false, reason: problem };
  return { ok: true };
}

/** Words that mark a possible explanation or opinion rather than an observed fact. */
const SPECULATIVE =
  /\b(might|may|perhaps|possibl[ey]|probably|likely|suggests?|seems?|appears? to|could (be|explain|mean)|one (possible )?explanation|maybe|I think|we think|I believe|we believe|in my opinion)\b/i;

/**
 * Keeps facts and interpretations apart: a sentence labelled as an
 * observation that speculates is shown as an interpretation instead.
 */
export function classifyStatement(kind: string, text: string): "observation" | "interpretation" {
  if (kind === "interpretation") return "interpretation";
  return SPECULATIVE.test(text) ? "interpretation" : "observation";
}
