/**
 * Data Explorer — selected findings and their exact numerical evidence.
 *
 * A "finding" is any result the student chooses to present: one question on
 * its own, or one question compared across the groups of another. Nothing is
 * filtered by size of difference or "interest". All numbers come from the
 * engine; the fact sentences below only restate them (no causal wording).
 */
import { compareGroups, describeQuestion } from "../engine";
import type {
  GroupComparison,
  NumericSummary,
  QuestionAnalysis,
  QuestionType,
  SurveyDataset,
} from "../engine";

/** Groups smaller than this are flagged (never excluded). */
export const SMALL_GROUP_SIZE = 5;

export type FindingRef =
  | { kind: "individual"; question: string }
  | { kind: "comparison"; group: string; target: string };

export interface IndividualEvidence {
  kind: "individual";
  analysis: QuestionAnalysis;
}

export interface ComparisonEvidence {
  kind: "comparison";
  comparison: GroupComparison;
  /** Labels of groups with fewer than SMALL_GROUP_SIZE respondents. */
  smallGroups: string[];
}

export interface SelectedFinding {
  id: string;
  ref: FindingRef;
  title: string;
  evidence: IndividualEvidence | ComparisonEvidence | null;
  /** Plain statements of the exact numbers, for the student and for later AI stages. */
  facts: string[];
  /** Set when the finding can no longer be computed (e.g. a question type was changed). */
  error?: string;
}

export const TYPE_LABELS: Record<QuestionType, string> = {
  single_choice: "Single choice",
  multiple_choice: "Multiple selection",
  ordinal: "Scale (ordered)",
  numeric: "Number",
  open_ended: "Written answer",
  metadata: "Not a question",
};

export function findingId(ref: FindingRef): string {
  return ref.kind === "individual"
    ? `ind:${ref.question}`
    : `cmp:${ref.group}→${ref.target}`;
}

export function findingTitle(ref: FindingRef): string {
  return ref.kind === "individual" ? ref.question : `${ref.target} — by ${ref.group}`;
}

// ── Formatting ────────────────────────────────────────────────────────────────

/** Percent with one decimal place, e.g. 57.142857 → "57.1%". */
export function pct(value: number): string {
  return `${(Math.round(value * 10) / 10).toFixed(1)}%`;
}

/** Number with at most `digits` decimals, trailing zeros removed. */
export function num(value: number, digits = 2): string {
  const f = Math.pow(10, digits);
  return String(Math.round(value * f) / f);
}

export function canGroupBy(type: QuestionType): boolean {
  return type === "single_choice" || type === "ordinal";
}

// ── Fact statements ───────────────────────────────────────────────────────────

function summaryText(s: NumericSummary): string {
  const parts = [`mean ${num(s.mean)}`, `median ${num(s.median)}`, `min ${num(s.min)}`, `max ${num(s.max)}`];
  return parts.join(", ");
}

function medianText(m: { lower: string; upper: string }): string {
  return m.lower === m.upper ? m.lower : `between "${m.lower}" and "${m.upper}"`;
}

/** Exact statements describing one question's results. */
export function analysisFacts(a: QuestionAnalysis): string[] {
  const { basis, stats } = a;
  const facts: string[] = [];
  const base = `${basis.valid} of ${basis.respondents} respondents gave a usable answer`;
  const skipped = basis.missing + basis.invalid;
  facts.push(skipped > 0 ? `${base} (${basis.missing} no answer${basis.invalid ? `, ${basis.invalid} unusable` : ""}).` : `${base}.`);

  switch (stats.kind) {
    case "categorical": {
      for (const o of stats.options) {
        facts.push(`${o.label}: ${o.count} (${pct(o.percent)} of ${basis.valid}).`);
      }
      if (stats.modes.length === 1) facts.push(`Most common answer: ${stats.modes[0]}.`);
      else if (stats.modes.length > 1) facts.push(`Most common answers (tied): ${stats.modes.join(", ")}.`);
      if (stats.median) facts.push(`Median answer: ${medianText(stats.median)}.`);
      if (stats.codedSummary) facts.push(`As numbers: ${summaryText(stats.codedSummary)} (n = ${stats.codedSummary.n}).`);
      break;
    }
    case "multiple": {
      facts.push("Respondents could select more than one option, so percentages add up to more than 100%.");
      for (const o of stats.options) {
        facts.push(`${o.label}: selected by ${o.count} of ${basis.valid} (${pct(o.percent)}).`);
      }
      if (stats.meanSelectionsPerRespondent !== null) {
        facts.push(`On average each respondent selected ${num(stats.meanSelectionsPerRespondent)} options.`);
      }
      break;
    }
    case "numeric": {
      if (stats.summary) facts.push(`n = ${stats.summary.n}: ${summaryText(stats.summary)}.`);
      break;
    }
    case "open_ended": {
      facts.push(`${stats.responses.length} written responses (${stats.distinct} different).`);
      const repeated = stats.responseCounts.filter((r) => r.count > 1);
      for (const r of repeated) facts.push(`"${r.label}" was written by ${r.count} respondents.`);
      break;
    }
    case "metadata": {
      facts.push(`${stats.distinct} different values.`);
      break;
    }
  }
  return facts;
}

/** Exact statements describing a group comparison. Describes; never explains. */
export function comparisonFacts(c: GroupComparison, smallGroups: string[]): string[] {
  const facts: string[] = [];
  const grouped = c.groups.reduce((s, g) => s + g.size, 0);
  facts.push(
    `Respondents grouped by "${c.group.header}": ${c.groups.map((g) => `${g.label} (n = ${g.size})`).join(", ")}.`
  );
  if (c.groupMissing > 0) {
    facts.push(`${c.groupMissing} of ${c.respondents} respondents did not answer "${c.group.header}" and are not in any group.`);
  } else if (grouped === c.respondents) {
    facts.push(`All ${c.respondents} respondents are in a group.`);
  }
  facts.push("Percentages are within each group (out of that group's usable answers).");
  if (c.target.type === "multiple_choice") {
    facts.push("Respondents could select more than one option, so percentages add up to more than 100%.");
  }

  for (const g of c.groups) {
    const { basis, stats } = g.analysis;
    const head = `${g.label} (${basis.valid} of ${g.size} answered)`;
    switch (stats.kind) {
      case "categorical":
      case "multiple":
        facts.push(`${head}: ${stats.options.map((o) => `${o.label} ${o.count} (${pct(o.percent)})`).join(", ")}.`);
        if (stats.kind === "categorical" && stats.median) facts.push(`${g.label}: median answer ${medianText(stats.median)}.`);
        if (stats.kind === "categorical" && stats.codedSummary) {
          facts.push(`${g.label}: as numbers, ${summaryText(stats.codedSummary)}.`);
        }
        break;
      case "numeric":
        facts.push(stats.summary ? `${head}: ${summaryText(stats.summary)}.` : `${head}: no numeric answers.`);
        break;
      case "open_ended":
        facts.push(`${head}: ${stats.responses.length} written responses.`);
        break;
      case "metadata":
        facts.push(`${head}: ${stats.distinct} different values.`);
        break;
    }
  }
  for (const label of smallGroups) {
    const size = c.groups.find((g) => g.label === label)?.size ?? 0;
    facts.push(`Small group: "${label}" has only ${size} respondent${size === 1 ? "" : "s"}, so one or two answers change its percentages a lot.`);
  }
  facts.push("This comparison shows how the groups answered; it does not show that one question causes the other.");
  return facts;
}

// ── Building a finding ────────────────────────────────────────────────────────

export function smallGroupsOf(c: GroupComparison): string[] {
  return c.groups.filter((g) => g.size < SMALL_GROUP_SIZE).map((g) => g.label);
}

/**
 * Computes a finding (with its exact evidence) from the current dataset.
 * Never throws: an impossible finding is returned with `error` set.
 */
export function buildFinding(dataset: SurveyDataset, ref: FindingRef): SelectedFinding {
  const id = findingId(ref);
  const title = findingTitle(ref);
  try {
    if (ref.kind === "individual") {
      const analysis = describeQuestion(dataset, ref.question);
      return { id, ref, title, evidence: { kind: "individual", analysis }, facts: analysisFacts(analysis) };
    }
    const comparison = compareGroups(dataset, ref.group, ref.target);
    const smallGroups = smallGroupsOf(comparison);
    return {
      id,
      ref,
      title,
      evidence: { kind: "comparison", comparison, smallGroups },
      facts: comparisonFacts(comparison, smallGroups),
    };
  } catch (err) {
    return {
      id,
      ref,
      title,
      evidence: null,
      facts: [],
      error: err instanceof Error ? err.message : "This result can no longer be calculated.",
    };
  }
}

/** Recomputes every selected finding (e.g. after a question type was corrected), keeping the order. */
export function refreshFindings(dataset: SurveyDataset, findings: SelectedFinding[]): SelectedFinding[] {
  return findings.map((f) => buildFinding(dataset, f.ref));
}

export function moveFinding(findings: SelectedFinding[], id: string, delta: -1 | 1): SelectedFinding[] {
  const i = findings.findIndex((f) => f.id === id);
  const j = i + delta;
  if (i < 0 || j < 0 || j >= findings.length) return findings;
  const next = [...findings];
  [next[i], next[j]] = [next[j], next[i]];
  return next;
}

// ── Histogram for numeric questions ───────────────────────────────────────────

export interface HistogramBin {
  label: string;
  count: number;
}

/**
 * Bars for a numeric question: one bar per value when there are few distinct
 * values, otherwise equal-width bins (lower bound inclusive; last bin inclusive).
 */
export function numericHistogram(valueCounts: { value: number; count: number }[], maxBars = 12): HistogramBin[] {
  if (valueCounts.length === 0) return [];
  const sorted = [...valueCounts].sort((a, b) => a.value - b.value);
  if (sorted.length <= maxBars) return sorted.map((v) => ({ label: num(v.value), count: v.count }));
  const min = sorted[0].value;
  const max = sorted[sorted.length - 1].value;
  const binCount = 8;
  const width = (max - min) / binCount;
  const bins = Array.from({ length: binCount }, (_, i) => {
    const lo = min + i * width;
    const hi = i === binCount - 1 ? max : min + (i + 1) * width;
    return { lo, hi, count: 0 };
  });
  for (const v of sorted) {
    const i = Math.min(binCount - 1, Math.floor((v.value - min) / width));
    bins[i].count += v.count;
  }
  // Labels read "from lo to under hi"; the last bin includes its upper bound.
  return bins.map((b, i) => ({
    label: i === binCount - 1 ? `${num(b.lo)} to ${num(b.hi)}` : `${num(b.lo)} to under ${num(b.hi)}`,
    count: b.count,
  }));
}
