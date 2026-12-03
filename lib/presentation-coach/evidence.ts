/**
 * Builds the coach request from the analysis engine's results.
 *
 * Everything numeric is calculated here, deterministically, from engine output:
 * the AI receives finished numbers and never has to calculate anything.
 */
import type { QuestionAnalysis, SurveyProfile } from "../engine";
import type { SelectedFinding } from "../explorer/findings";
import { analysisFacts, canGroupBy, num, pct } from "../explorer/findings";
import type { ResearchContext } from "../research-context";
import type {
  CoachContext,
  CoachFindingInput,
  CoachRequest,
  ComparisonSummary,
  GroupSummary,
  NumericSummaryLite,
  OptionSummary,
  QuestionSummary,
} from "./types";

/** Written answers sent per open-ended question, and their maximum length. */
export const MAX_RESPONSES = 30;
export const MAX_RESPONSE_CHARS = 200;

// ── Small helpers ─────────────────────────────────────────────────────────────

function percentOf(count: number, total: number): number {
  return total > 0 ? (count / total) * 100 : 0;
}

function quoted(label: string): string {
  return `"${label}"`;
}

function listLabels(labels: string[]): string {
  const q = labels.map(quoted);
  if (q.length <= 1) return q.join("");
  return `${q.slice(0, -1).join(", ")} and ${q[q.length - 1]}`;
}

/**
 * Splits a scale (lowest → highest) into its lower and upper halves.
 * With an odd number of levels the middle level belongs to neither half.
 */
export function scaleHalves<T>(levels: T[]): { lower: T[]; middle: T | null; upper: T[] } {
  const half = Math.floor(levels.length / 2);
  return {
    lower: levels.slice(0, half),
    middle: levels.length % 2 === 1 ? levels[half] : null,
    upper: levels.slice(levels.length - half),
  };
}

function lite(s: { n: number; mean: number; median: number; min: number; max: number }): NumericSummaryLite {
  return { n: s.n, mean: s.mean, median: s.median, min: s.min, max: s.max };
}

// ── Question summaries ────────────────────────────────────────────────────────

function optionsOf(a: QuestionAnalysis): OptionSummary[] | undefined {
  const s = a.stats;
  if (s.kind !== "categorical" && s.kind !== "multiple") return undefined;
  return s.options.map((o) => ({ label: o.label, count: o.count, percent: o.percent }));
}

function scaleKindOf(a: QuestionAnalysis): "scale" | "ranges" | undefined {
  const s = a.stats;
  if (s.kind !== "categorical" || !s.ordered) return undefined;
  return s.orderSource === "numeric_ranges" ? "ranges" : "scale";
}

function numericOf(a: QuestionAnalysis): NumericSummaryLite | undefined {
  const s = a.stats;
  if (s.kind === "numeric" && s.summary) return lite(s.summary);
  if (s.kind === "categorical" && s.codedSummary) return lite(s.codedSummary);
  return undefined;
}

/** Deterministic extra facts for one question (numbers calculated here, not by AI). */
/** How to name the two ends of a scale in sentences. */
export function scaleEnds(kind: "scale" | "ranges" | undefined): { upper: string; lower: string; middle: string } {
  return kind === "ranges"
    ? { upper: "Higher ranges", lower: "Lower ranges", middle: "Middle range" }
    : { upper: "Upper end of the scale", lower: "Lower end of the scale", middle: "Middle of the scale" };
}

export function questionHighlights(
  q: Pick<QuestionSummary, "valid" | "options" | "ordered" | "scaleKind" | "multiple" | "numeric">
): string[] {
  const out: string[] = [];
  const { valid, options } = q;
  if (options && options.length > 0 && valid > 0) {
    if (q.ordered && options.length >= 3) {
      const { lower, middle, upper } = scaleHalves(options);
      const ends = scaleEnds(q.scaleKind);
      const up = upper.reduce((s, o) => s + o.count, 0);
      const low = lower.reduce((s, o) => s + o.count, 0);
      out.push(
        `${ends.upper} (${listLabels(upper.map((o) => o.label))}) combined: ${up} of ${valid} (${pct(percentOf(up, valid))}).`
      );
      out.push(
        `${ends.lower} (${listLabels(lower.map((o) => o.label))}) combined: ${low} of ${valid} (${pct(percentOf(low, valid))}).`
      );
      if (middle) out.push(`${ends.middle} (${quoted(middle.label)}): ${middle.count} of ${valid} (${pct(middle.percent)}).`);
      const unchosen = options.filter((o) => o.count === 0).map((o) => o.label);
      if (unchosen.length > 0) out.push(`Nobody chose ${listLabels(unchosen)}.`);
    } else {
      const sorted = [...options].sort((a, b) => b.count - a.count);
      const top = sorted[0];
      const tied = sorted.filter((o) => o.count === top.count);
      if (tied.length === 1 && sorted.length > 1) {
        out.push(`${quoted(top.label)} was chosen by ${top.count} of ${valid} (${pct(top.percent)}), the most of any answer.`);
      }
      if (!q.multiple && sorted.length >= 2) {
        const [a, b] = sorted;
        const both = a.count + b.count;
        out.push(`The two most common answers (${listLabels([a.label, b.label])}) together: ${both} of ${valid} (${pct(percentOf(both, valid))}).`);
      }
    }
  }
  if (q.numeric && q.numeric.n > 0) {
    out.push(`Answers ranged from ${num(q.numeric.min)} to ${num(q.numeric.max)}.`);
  }
  return out;
}

export function summarizeQuestion(a: QuestionAnalysis): QuestionSummary {
  const s = a.stats;
  const base: QuestionSummary = {
    id: a.question.id,
    header: a.question.header,
    type: a.question.type,
    groupable: canGroupBy(a.question.type),
    respondents: a.basis.respondents,
    valid: a.basis.valid,
    options: optionsOf(a),
    ordered: s.kind === "categorical" ? s.ordered : undefined,
    scaleKind: scaleKindOf(a),
    multiple: s.kind === "multiple" ? true : undefined,
    numeric: numericOf(a),
    responses:
      s.kind === "open_ended"
        ? s.responses.slice(0, MAX_RESPONSES).map((r) => (r.length > MAX_RESPONSE_CHARS ? `${r.slice(0, MAX_RESPONSE_CHARS)}…` : r))
        : undefined,
    facts: analysisFacts(a),
    highlights: [],
  };
  base.highlights = questionHighlights(base);
  return base;
}

// ── Comparison summaries ──────────────────────────────────────────────────────

function groupName(label: string): string {
  return quoted(label);
}

/** Deterministic group-by-group facts: who chose each answer most and least, and the gap. */
export function comparisonHighlights(c: ComparisonSummary): string[] {
  const out: string[] = [];
  const groups = c.groups.filter((g) => g.valid > 0);
  if (groups.length < 2) return out;

  const first = groups[0];
  if (first.options) {
    const labels = first.options.map((o) => o.label);
    const ordered = c.targetType === "ordinal" && labels.length >= 3;
    for (const label of labels) {
      const rows = groups.map((g) => {
        const o = g.options?.find((x) => x.label === label);
        return { g, count: o?.count ?? 0, percent: o?.percent ?? 0 };
      });
      if (rows.every((r) => r.count === 0)) continue;
      out.push(gapLine(`${quoted(label)}`, rows));
    }
    if (ordered) {
      const { upper } = scaleHalves(labels);
      const rows = groups.map((g) => {
        const count = (g.options ?? []).filter((o) => upper.includes(o.label)).reduce((s, o) => s + o.count, 0);
        return { g, count, percent: percentOf(count, g.valid) };
      });
      out.push(gapLine(`${scaleEnds(c.targetScaleKind).upper} (${listLabels(upper)}) combined`, rows));
    }
  } else if (first.numeric) {
    const rows = groups.filter((g) => g.numeric && g.numeric.n > 0);
    if (rows.length >= 2) {
      const sorted = [...rows].sort((a, b) => b.numeric!.mean - a.numeric!.mean);
      const hi = sorted[0];
      const lo = sorted[sorted.length - 1];
      out.push(
        `Average: ${rows.map((g) => `${groupName(g.label)} ${num(g.numeric!.mean)}`).join(", ")}. ` +
          `Highest ${groupName(hi.label)}, lowest ${groupName(lo.label)}; difference ${num(hi.numeric!.mean - lo.numeric!.mean)}.`
      );
    }
  }
  return out;
}

function gapLine(what: string, rows: { g: GroupSummary; count: number; percent: number }[]): string {
  const parts = rows.map((r) => `${groupName(r.g.label)} ${pct(r.percent)} (${r.count} of ${r.g.valid})`);
  const sorted = [...rows].sort((a, b) => b.percent - a.percent);
  const hi = sorted[0];
  const lo = sorted[sorted.length - 1];
  const gap = Math.round((hi.percent - lo.percent) * 10) / 10;
  const tail =
    gap === 0
      ? "the same in every group."
      : `highest in ${groupName(hi.g.label)}, lowest in ${groupName(lo.g.label)}; difference ${gap.toFixed(1)} percentage points.`;
  return `${what}: ${parts.join(" vs ")} — ${tail}`;
}

// ── Facts filter ──────────────────────────────────────────────────────────────

/**
 * The coach should talk about what the data shows, not dwell on caveats.
 * Group sizes stay in the facts (n = …), so nothing is hidden.
 */
function coachFacts(facts: string[]): string[] {
  return facts.filter((f) => !/^Small group:/.test(f) && !/does not show that one question causes/.test(f));
}

// ── Fingerprint ───────────────────────────────────────────────────────────────

/** Short, stable hash (djb2) — enough to notice that something changed. */
export function hashString(text: string): string {
  let h = 5381;
  for (let i = 0; i < text.length; i++) h = ((h << 5) + h + text.charCodeAt(i)) | 0;
  return (h >>> 0).toString(36);
}

// ── Request ───────────────────────────────────────────────────────────────────

export function coachContext(ctx: ResearchContext): CoachContext {
  return {
    topic: (ctx.topic ?? "").trim(),
    researchQuestion: (ctx.researchQuestion ?? "").trim(),
    hypothesis: (ctx.hypothesis ?? "").trim(),
  };
}

export function buildCoachRequest(
  profile: SurveyProfile,
  selected: SelectedFinding[],
  researchContext: ResearchContext
): CoachRequest {
  const questions = profile.questions
    .filter((a) => a.question.type !== "metadata")
    .map(summarizeQuestion);

  const findings: CoachFindingInput[] = selected
    .filter((f) => !f.error && f.evidence)
    .map((f, i) => {
      const key = `F${i + 1}`;
      if (f.evidence!.kind === "individual") {
        const question = { ...summarizeQuestion(f.evidence!.analysis), facts: coachFacts(f.facts) };
        return { key, id: f.id, ref: f.ref, title: f.title, facts: question.facts, highlights: question.highlights, question };
      }
      const c = f.evidence!.comparison;
      const comparison: ComparisonSummary = {
        groupHeader: c.group.header,
        targetHeader: c.target.header,
        targetType: c.target.type,
        targetScaleKind: c.target.orderSource === "numeric_ranges" ? "ranges" : c.target.type === "ordinal" ? "scale" : undefined,
        multiple: c.target.type === "multiple_choice",
        groups: c.groups.map((g) => ({
          label: g.label,
          size: g.size,
          valid: g.analysis.basis.valid,
          options: optionsOf(g.analysis),
          numeric: numericOf(g.analysis),
        })),
      };
      return {
        key,
        id: f.id,
        ref: f.ref,
        title: f.title,
        facts: coachFacts(f.facts),
        highlights: comparisonHighlights(comparison),
        comparison,
      };
    });

  const context = coachContext(researchContext);
  const fingerprint = hashString(
    // Sorted: reordering findings does not make the advice out of date (talking points are per finding).
    JSON.stringify({
      context,
      questions: questions.map((q) => q.facts),
      findings: findings.map((f) => [f.id, f.facts]).sort((x, y) => String(x[0]).localeCompare(String(y[0]))),
    })
  );
  return { context, respondents: profile.respondents, questions, findings, fingerprint };
}
