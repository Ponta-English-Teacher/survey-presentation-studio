import type {
  CategoricalStats,
  MetadataStats,
  MultipleStats,
  NumericStats,
  NumericSummary,
  OpenEndedStats,
  OptionCount,
  Question,
  QuestionAnalysis,
  ResponseBasis,
} from "./types";
import { isMissing, normalizeKey, parseNumber, splitSelections } from "./values";

// ── Numeric summary ───────────────────────────────────────────────────────────

/** Linear-interpolation quantile (the common "type 7" definition). `sorted` must be ascending. */
function quantile(sorted: number[], p: number): number {
  const pos = (sorted.length - 1) * p;
  const lo = Math.floor(pos);
  const hi = Math.ceil(pos);
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (pos - lo);
}

export function summarizeNumbers(values: number[]): NumericSummary | null {
  const n = values.length;
  if (n === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const sum = sorted.reduce((a, b) => a + b, 0);
  const mean = sum / n;
  const sd =
    n < 2 ? null : Math.sqrt(sorted.reduce((a, v) => a + (v - mean) ** 2, 0) / (n - 1));
  return {
    n,
    min: sorted[0],
    max: sorted[n - 1],
    mean,
    median: quantile(sorted, 0.5),
    sd,
    q1: quantile(sorted, 0.25),
    q3: quantile(sorted, 0.75),
    sum,
  };
}

// ── Tallying labels ───────────────────────────────────────────────────────────

interface Tally {
  /** key → count, in first-appearance order */
  counts: Map<string, number>;
  /** key → most common original spelling */
  display: Map<string, string>;
}

function tally(labels: string[]): Tally {
  const counts = new Map<string, number>();
  const spellings = new Map<string, Map<string, number>>();
  for (const label of labels) {
    const key = normalizeKey(label);
    counts.set(key, (counts.get(key) ?? 0) + 1);
    const forms = spellings.get(key) ?? new Map<string, number>();
    forms.set(label, (forms.get(label) ?? 0) + 1);
    spellings.set(key, forms);
  }
  const display = new Map<string, string>();
  for (const [key, forms] of spellings) {
    let best = "";
    let bestCount = -1;
    for (const [form, c] of forms) {
      if (c > bestCount) {
        best = form;
        bestCount = c;
      }
    }
    display.set(key, best);
  }
  return { counts, display };
}

function optionCount(label: string, count: number, valid: number, respondents: number): OptionCount {
  return {
    label,
    count,
    percent: valid > 0 ? (count / valid) * 100 : 0,
    percentOfRespondents: respondents > 0 ? (count / respondents) * 100 : 0,
  };
}

function capitalizeFirst(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

// ── Public helpers ────────────────────────────────────────────────────────────

/**
 * The canonical answer label for a raw cell, or null if the cell is missing.
 * Numeric-coded ordinal answers ("3.0") are written the way the scale writes them ("3").
 */
export function answerLabel(question: Question, raw: string | undefined): string | null {
  if (isMissing(raw)) return null;
  const v = raw!.trim();
  if (question.type === "ordinal" && question.numericCoded) {
    const num = parseNumber(v);
    return num === null ? v : String(num);
  }
  return v;
}

export interface DescribeOptions {
  /**
   * Show exactly these answer labels, in this order (used when comparing groups so every
   * group's table lines up and unchosen options appear with 0).
   */
  labelOrder?: string[];
}

/**
 * Describes one question from the raw cell values of the respondents in scope.
 * `rawValues` has one entry per respondent (undefined/blank = missing).
 */
export function describeValues(
  question: Question,
  rawValues: (string | undefined)[],
  options: DescribeOptions = {}
): QuestionAnalysis {
  const respondents = rawValues.length;
  const present = rawValues.map((v) => (isMissing(v) ? null : v!.trim()));
  const missing = present.filter((v) => v === null).length;
  const answered = present.filter((v): v is string => v !== null);

  switch (question.type) {
    case "single_choice":
    case "ordinal":
      return describeCategorical(question, answered, respondents, missing, options);
    case "multiple_choice":
      return describeMultiple(question, answered, respondents, missing, options);
    case "numeric":
      return describeNumeric(question, answered, respondents, missing);
    case "open_ended":
      return describeOpen(question, answered, respondents, missing);
    case "metadata":
      return describeMetadata(question, answered, respondents, missing);
  }
}

// ── Single choice & ordinal ───────────────────────────────────────────────────

function describeCategorical(
  question: Question,
  answered: string[],
  respondents: number,
  missing: number,
  opts: DescribeOptions
): QuestionAnalysis {
  const ordered = question.type === "ordinal";
  const labels: string[] = [];
  let invalid = 0;
  const codes: number[] = [];

  for (const raw of answered) {
    const label = answerLabel(question, raw)!;
    if (question.numericCoded) {
      const num = parseNumber(raw);
      if (num === null) {
        invalid++;
        continue;
      }
      codes.push(num);
    }
    labels.push(label);
  }

  const { counts, display } = tally(labels);
  const valid = labels.length;

  // Decide the order in which answer labels are listed.
  const declared: string[] = opts.labelOrder ?? (ordered ? question.ordinalOrder ?? [] : []);
  const orderKeys: string[] = [];
  const seen = new Set<string>();
  const labelFor = new Map<string, string>();
  for (const d of declared) {
    const key = normalizeKey(d);
    if (seen.has(key)) continue;
    seen.add(key);
    orderKeys.push(key);
    labelFor.set(key, display.get(key) ?? (opts.labelOrder ? d : capitalizeFirst(d)));
  }
  // Answers not in the declared order go at the end, in first-appearance order.
  const extras = [...counts.keys()].filter((k) => !seen.has(k));

  let keys: string[];
  if (opts.labelOrder || (ordered && declared.length > 0)) {
    keys = [...orderKeys, ...extras];
  } else if (ordered) {
    keys = extras; // ordinal requested but order unknown: first appearance, flagged via orderSource
  } else {
    keys = [...extras].sort((a, b) => counts.get(b)! - counts.get(a)!); // stable: ties keep first-appearance order
  }

  const optionList = keys.map((k) =>
    optionCount(labelFor.get(k) ?? display.get(k)!, counts.get(k) ?? 0, valid, respondents)
  );

  const top = Math.max(0, ...optionList.map((o) => o.count));
  const modes = top > 0 ? optionList.filter((o) => o.count === top).map((o) => o.label) : [];

  const stats: CategoricalStats = {
    kind: "categorical",
    ordered,
    orderSource: ordered ? question.orderSource ?? "unknown" : undefined,
    options: optionList,
    modes,
  };

  if (ordered && valid > 0) {
    // Median by scale position: expand answers into their option positions.
    const positions: number[] = [];
    optionList.forEach((o, idx) => {
      for (let i = 0; i < o.count; i++) positions.push(idx);
    });
    positions.sort((a, b) => a - b);
    const n = positions.length;
    if (n > 0 && question.orderSource !== "unknown") {
      stats.median = {
        lower: optionList[positions[Math.floor((n - 1) / 2)]].label,
        upper: optionList[positions[Math.floor(n / 2)]].label,
      };
    }
  }
  if (ordered && question.numericCoded) stats.codedSummary = summarizeNumbers(codes);

  const basis: ResponseBasis = { respondents, valid, missing, invalid };
  return { question, basis, stats };
}

// ── Multiple selection ────────────────────────────────────────────────────────

function describeMultiple(
  question: Question,
  answered: string[],
  respondents: number,
  missing: number,
  opts: DescribeOptions
): QuestionAnalysis {
  const delimiter = question.delimiter ?? ",";
  const allSelections: string[] = [];
  let valid = 0;
  let noSelection = 0;

  for (const raw of answered) {
    const picked = splitSelections(raw, delimiter, question.options);
    // Count each option once per respondent, even if it was typed twice.
    const unique = [...new Map(picked.map((p) => [normalizeKey(p), p])).values()];
    if (unique.length === 0) {
      noSelection++;
      continue;
    }
    valid++;
    allSelections.push(...unique);
  }

  const { counts, display } = tally(allSelections);
  const declared = opts.labelOrder ?? question.options ?? [];
  const seen = new Set<string>();
  const orderKeys: string[] = [];
  const labelFor = new Map<string, string>();
  for (const d of declared) {
    const key = normalizeKey(d);
    if (seen.has(key)) continue;
    seen.add(key);
    orderKeys.push(key);
    labelFor.set(key, display.get(key) ?? d);
  }
  const extras = [...counts.keys()].filter((k) => !seen.has(k));

  const keys = opts.labelOrder
    ? [...orderKeys, ...extras]
    : [...orderKeys, ...extras].sort((a, b) => (counts.get(b) ?? 0) - (counts.get(a) ?? 0));

  const stats: MultipleStats = {
    kind: "multiple",
    delimiter,
    options: keys.map((k) =>
      optionCount(labelFor.get(k) ?? display.get(k)!, counts.get(k) ?? 0, valid, respondents)
    ),
    totalSelections: allSelections.length,
    meanSelectionsPerRespondent: valid > 0 ? allSelections.length / valid : null,
  };

  // Answers that held only delimiters carry no selection: report them as missing, not valid.
  const basis: ResponseBasis = { respondents, valid, missing: missing + noSelection, invalid: 0 };
  return { question, basis, stats };
}

// ── Numeric ───────────────────────────────────────────────────────────────────

function describeNumeric(
  question: Question,
  answered: string[],
  respondents: number,
  missing: number
): QuestionAnalysis {
  const values: number[] = [];
  const invalidResponses: string[] = [];
  for (const raw of answered) {
    const num = parseNumber(raw);
    if (num === null) invalidResponses.push(raw);
    else values.push(num);
  }
  const byValue = new Map<number, number>();
  for (const v of values) byValue.set(v, (byValue.get(v) ?? 0) + 1);

  const stats: NumericStats = {
    kind: "numeric",
    summary: summarizeNumbers(values),
    valueCounts: [...byValue.entries()].sort((a, b) => a[0] - b[0]).map(([value, count]) => ({ value, count })),
    invalidResponses,
  };
  return {
    question,
    basis: { respondents, valid: values.length, missing, invalid: invalidResponses.length },
    stats,
  };
}

// ── Open-ended ────────────────────────────────────────────────────────────────

function describeOpen(
  question: Question,
  answered: string[],
  respondents: number,
  missing: number
): QuestionAnalysis {
  const { counts, display } = tally(answered);
  const valid = answered.length;
  const stats: OpenEndedStats = {
    kind: "open_ended",
    responses: answered,
    distinct: counts.size,
    responseCounts: [...counts.entries()]
      .sort((a, b) => b[1] - a[1])
      .map(([key, count]) => optionCount(display.get(key)!, count, valid, respondents)),
  };
  return { question, basis: { respondents, valid, missing, invalid: 0 }, stats };
}

// ── Metadata ──────────────────────────────────────────────────────────────────

function describeMetadata(
  question: Question,
  answered: string[],
  respondents: number,
  missing: number
): QuestionAnalysis {
  const stats: MetadataStats = {
    kind: "metadata",
    distinct: new Set(answered.map(normalizeKey)).size,
    first: answered[0],
    last: answered[answered.length - 1],
  };
  return { question, basis: { respondents, valid: answered.length, missing, invalid: 0 }, stats };
}
