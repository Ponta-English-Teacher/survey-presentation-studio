import { normalizeKey } from "./values";
import type { OrderSource } from "./types";

export interface OrdinalInference {
  /** Labels from lowest to highest (display spelling). */
  order: string[];
  source: OrderSource;
  /** True when several plausible orderings/scales fit and the student should confirm. */
  ambiguous: boolean;
  reason: string;
}

// ── Known response scales (lowest → highest) ──────────────────────────────────

const SCALES: string[][] = [
  // agreement
  ["Strongly disagree", "Disagree", "Agree", "Strongly agree"],
  ["Strongly disagree", "Disagree", "Neutral", "Agree", "Strongly agree"],
  ["Strongly disagree", "Disagree", "Neither agree nor disagree", "Agree", "Strongly agree"],
  ["Strongly disagree", "Disagree", "Somewhat disagree", "Neither agree nor disagree", "Somewhat agree", "Agree", "Strongly agree"],
  // frequency
  ["Never", "Sometimes", "Often", "Always"],
  ["Never", "Rarely", "Sometimes", "Often", "Always"],
  ["Never", "Rarely", "Occasionally", "Sometimes", "Often", "Very often", "Always"],
  ["Never", "Seldom", "Sometimes", "Often", "Always"],
  ["Never", "Rarely", "Once a week", "Several times a week", "Daily"],
  ["Never", "Rarely", "Once a week", "Several times a week", "Every day"],
  ["Never", "Rarely", "Once a month", "Once a week", "Several times a week", "Daily"],
  ["Never", "Less than once a week", "Once a week", "Several times a week", "Daily"],
  ["Never", "Rarely", "Sometimes", "Often", "Very often"],
  // satisfaction / quality / amount
  ["Very dissatisfied", "Dissatisfied", "Neutral", "Satisfied", "Very satisfied"],
  ["Poor", "Fair", "Good", "Very good", "Excellent"],
  ["Very low", "Low", "Medium", "High", "Very high"],
  ["Very low", "Low", "Moderate", "High", "Very high"],
  ["Not at all", "A little", "Somewhat", "Quite a bit", "A great deal"],
  ["Not at all", "Slightly", "Moderately", "Very", "Extremely"],
  ["Not important at all", "Slightly important", "Moderately important", "Very important", "Extremely important"],
  ["Very unlikely", "Unlikely", "Neutral", "Likely", "Very likely"],
  ["Very unlikely", "Unlikely", "Likely", "Very likely"],
  // Japanese
  ["全くそう思わない", "そう思わない", "どちらでもない", "そう思う", "とてもそう思う"],
  ["全くそう思わない", "そう思わない", "どちらともいえない", "そう思う", "非常にそう思う"],
  ["全くない", "あまりない", "ときどきある", "よくある", "いつもある"],
];

function labelKey(s: string): string {
  return normalizeKey(s).replace(/[.。]$/, "");
}

/**
 * Finds the known scale that contains every observed label. If several scales
 * fit, a 5-point scale is preferred and the result is flagged ambiguous.
 */
function matchScaleTemplate(labels: string[]): OrdinalInference | null {
  if (labels.length < 2) return null;
  const observed = labels.map(labelKey);
  const covering = SCALES.filter((scale) => {
    const keys = new Set(scale.map(labelKey));
    return observed.every((k) => keys.has(k));
  });
  if (covering.length === 0) return null;
  // Several scales fit: prefer a 5-point scale (by far the most common in survey forms),
  // otherwise the closest length to 5. The result is flagged ambiguous for the student to confirm.
  const best = [...covering].sort(
    (a, b) => Math.abs(a.length - 5) - Math.abs(b.length - 5) || a.length - b.length
  )[0];
  // Only a disagreement about the ORDER of the answers actually given makes the result ambiguous.
  const observedSet = new Set(observed);
  const distinctShapes = new Set(covering.map((c) => c.map(labelKey).filter((k) => observedSet.has(k)).join("|")));
  const observedByKey = new Map(labels.map((l) => [labelKey(l), l]));
  return {
    order: best.map((level) => observedByKey.get(labelKey(level)) ?? level),
    source: "scale_template",
    ambiguous: distinctShapes.size > 1,
    reason:
      distinctShapes.size > 1
        ? "Answers fit more than one standard rating scale; a 5-point scale was assumed."
        : "Answers match a standard rating scale.",
  };
}

// ── Numeric ranges: "Less than ¥5,000", "¥5,000–¥10,000", "3 hours or more" … ─

const NUM = "(\\d[\\d,]*(?:\\.\\d+)?)";
const CUR = "[¥$€£]?\\s*";

function toNumber(s: string): number {
  return Number(s.replace(/,/g, ""));
}

interface BracketKey {
  lo: number;
  hi: number;
}

function bracketKey(label: string): BracketKey | null {
  const s = label.normalize("NFKC").toLowerCase().trim();
  let m: RegExpMatchArray | null;

  // "less than 5,000", "under 5000", "up to 3", "<5", "5,000円未満", "5000円以下"
  m = s.match(new RegExp(`^(?:less than|under|below|up to|fewer than|at most|<=?)\\s*${CUR}${NUM}`));
  if (m) {
    const v = toNumber(m[1]);
    return { lo: v - 1e-6 * Math.max(1, Math.abs(v)), hi: v };
  }
  m = s.match(new RegExp(`^${CUR}${NUM}\\s*(?:円|yen|時間|分|回|日|人)?\\s*(?:未満|以下)$`));
  if (m) {
    const v = toNumber(m[1]);
    return { lo: v - 1e-6 * Math.max(1, Math.abs(v)), hi: v };
  }

  // "more than 20,000", "over 20000", "at least 3", ">20,000", "20,000円以上"
  m = s.match(new RegExp(`^(?:more than|over|above|at least|greater than|>=?)\\s*${CUR}${NUM}`));
  if (m) {
    const v = toNumber(m[1]);
    return { lo: v + 1e-6 * Math.max(1, Math.abs(v)), hi: Infinity };
  }
  m = s.match(new RegExp(`^${CUR}${NUM}\\s*(?:円|yen|時間|分|回|日|人)?\\s*以上$`));
  if (m) return { lo: toNumber(m[1]), hi: Infinity };
  // "10+", "10 or more", "10 or over"
  m = s.match(new RegExp(`^${CUR}${NUM}\\s*(?:[a-z%円時間分回日人]*)\\s*(?:\\+|or more|or over|and over|and above)`));
  if (m) return { lo: toNumber(m[1]), hi: Infinity };

  // ranges: "5,000-10,000", "¥5,000–¥10,000", "1 to 2 hours", "5,000〜10,000円"
  m = s.match(new RegExp(`${CUR}${NUM}\\s*[a-z円時間分回日人%]*\\s*(?:[-–—~〜～]|to)\\s*${CUR}${NUM}`));
  if (m) return { lo: toNumber(m[1]), hi: toNumber(m[2]) };

  // a single number with an optional unit: "5000 yen", "3 hours", "¥3,000"
  m = s.match(new RegExp(`^${CUR}${NUM}\\s*(?:yen|円|hours?|hrs?|h|minutes?|mins?|times?|days?|years?|people|%)?$`));
  if (m) {
    const v = toNumber(m[1]);
    return { lo: v, hi: v };
  }
  return null;
}

function matchNumericRanges(labels: string[]): OrdinalInference | null {
  if (labels.length < 2) return null;
  const keyed = labels.map((label, i) => ({ label, i, key: bracketKey(label) }));
  if (keyed.some((k) => k.key === null)) return null;
  // At least two different positions, otherwise the "order" is meaningless.
  if (new Set(keyed.map((k) => `${k.key!.lo}|${k.key!.hi}`)).size < 2) return null;
  keyed.sort((a, b) => a.key!.lo - b.key!.lo || a.key!.hi - b.key!.hi || a.i - b.i);
  return {
    order: keyed.map((k) => k.label),
    source: "numeric_ranges",
    ambiguous: labels.length < 3,
    reason: "Answers are numeric ranges, ordered by their numbers (not alphabetically).",
  };
}

// ── Public ────────────────────────────────────────────────────────────────────

/**
 * Infers the low→high order of text answers from a rating scale or from numbers
 * inside the labels. Returns null when no meaningful order can be determined.
 * `distinctLabels` are the distinct valid answers (display spelling).
 */
export function inferTextOrdinal(distinctLabels: string[]): OrdinalInference | null {
  return matchScaleTemplate(distinctLabels) ?? matchNumericRanges(distinctLabels);
}

/**
 * Levels for answers that are plain numbers used as a rating (1–5, 1–7, 0–10, …).
 * Unchosen levels at the ends are included so a 5-point scale always shows all 5.
 */
export function numericScaleLevels(values: number[], header = ""): string[] {
  // An explicit range in the question ("(1–5)", "1 to 7") is the scale, even if the ends were never chosen.
  const r = header.normalize("NFKC").match(/(?:^|[^\d])([01])\s*(?:-|–|—|to|~|〜)\s*(5|7|10)(?!\d)/i);
  if (r) {
    const [lo, hi] = [Number(r[1]), Number(r[2])];
    if (values.every((v) => v >= lo && v <= hi)) {
      const levels: string[] = [];
      for (let v = lo; v <= hi; v++) levels.push(String(v));
      return levels;
    }
  }
  const min = Math.min(...values);
  const max = Math.max(...values);
  const lo = min <= 0 ? Math.floor(min) : 1;
  const hi =
    min <= 0
      ? max <= 10 ? 10 : Math.ceil(max) // 0-based scales are almost always 0–10
      : max <= 5 ? 5 : max <= 7 ? 7 : max <= 10 ? 10 : Math.ceil(max);
  const levels: string[] = [];
  for (let v = lo; v <= hi; v++) levels.push(String(v));
  return levels;
}
