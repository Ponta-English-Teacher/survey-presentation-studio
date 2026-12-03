/**
 * Builds the advice request: every question and the automatic comparisons,
 * with exact numbers calculated by the engine.
 */
import type { GroupComparison, QuestionAnalysis, SurveyProfile, SurveyDataset } from "../engine";
import { num, pct } from "../explorer/findings";
import { coachContext, hashString, scaleHalves, summarizeQuestion } from "../presentation-coach/evidence";
import type { ComparisonSummary, GroupSummary, OptionSummary } from "../presentation-coach/types";
import type { ResearchContext } from "../research-context";
import { candidateComparisons } from "./comparisons";
import type { AdviceComparison, AdviceRequest } from "./types";

/** Written answers sent per question (all of them for a class survey). */
const MAX_WRITTEN = 120;
const MAX_WRITTEN_CHARS = 300;

function optionsOf(a: QuestionAnalysis): OptionSummary[] | undefined {
  const s = a.stats;
  if (s.kind !== "categorical" && s.kind !== "multiple") return undefined;
  return s.options.map((o) => ({ label: o.label, count: o.count, percent: o.percent }));
}

function numericOf(a: QuestionAnalysis) {
  const s = a.stats;
  const x = s.kind === "numeric" ? s.summary : s.kind === "categorical" ? s.codedSummary : null;
  return x ? { n: x.n, mean: x.mean, median: x.median, min: x.min, max: x.max } : undefined;
}

export function comparisonSummary(c: GroupComparison): ComparisonSummary {
  return {
    groupHeader: c.group.header,
    targetHeader: c.target.header,
    targetType: c.target.type,
    multiple: c.target.type === "multiple_choice",
    groups: c.groups.map(
      (g): GroupSummary => ({ label: g.label, size: g.size, valid: g.analysis.basis.valid, options: optionsOf(g.analysis), numeric: numericOf(g.analysis) })
    ),
  };
}

function cell(count: number, total: number): string {
  return `${count}/${total} (${pct(total > 0 ? (count / total) * 100 : 0)})`;
}

/** Exact results of a comparison as readable lines. */
export function comparisonLines(c: GroupComparison): string[] {
  const groups = c.groups;
  const lines = [
    `Groups (by "${c.group.header}"): ${groups.map((g) => `"${g.label}" (${g.analysis.basis.valid} answered)`).join(", ")}`,
  ];
  const first = groups[0]?.analysis.stats;
  if (first && (first.kind === "categorical" || first.kind === "multiple")) {
    if (first.kind === "multiple") lines.push("(Respondents could choose several options; percentages are not exclusive.)");
    const labels = first.options.map((o) => o.label);
    const countOf = (g: (typeof groups)[number], set: string[]) => {
      const s = g.analysis.stats;
      const opts = s.kind === "categorical" || s.kind === "multiple" ? s.options : [];
      return opts.filter((o) => set.includes(o.label)).reduce((t, o) => t + o.count, 0);
    };
    for (const l of labels) lines.push(`"${l}": ${groups.map((g) => cell(countOf(g, [l]), g.analysis.basis.valid)).join(" | ")}`);
    if (first.kind === "categorical" && first.ordered && labels.length >= 3) {
      const h = scaleHalves(labels);
      lines.push(`Upper end (${h.upper.join(" + ")}) combined: ${groups.map((g) => cell(countOf(g, h.upper), g.analysis.basis.valid)).join(" | ")}`);
      lines.push(`Lower end (${h.lower.join(" + ")}) combined: ${groups.map((g) => cell(countOf(g, h.lower), g.analysis.basis.valid)).join(" | ")}`);
    }
  }
  const means = groups.map((g) => numericOf(g.analysis));
  if (means.some(Boolean)) lines.push(`Average: ${means.map((m) => (m ? num(m.mean) : "–")).join(" | ")}`);
  return lines;
}

export function buildAdviceRequest(dataset: SurveyDataset, profile: SurveyProfile, researchContext: ResearchContext): AdviceRequest {
  const questions = profile.questions
    .filter((a) => a.question.type !== "metadata")
    .map((a) => {
      const q = summarizeQuestion(a);
      if (a.stats.kind === "open_ended") {
        q.responses = a.stats.responses.slice(0, MAX_WRITTEN).map((r) => (r.length > MAX_WRITTEN_CHARS ? `${r.slice(0, MAX_WRITTEN_CHARS)}…` : r));
      }
      return q;
    });
  const comparisons: AdviceComparison[] = candidateComparisons(dataset).map((c) => ({
    id: c.spec.id,
    groupHeader: c.spec.groupHeader,
    targetHeader: c.spec.targetHeader,
    groups: c.spec.groups,
    score: c.score,
    summary: comparisonSummary(c.comparison),
    lines: comparisonLines(c.comparison),
  }));
  const context = coachContext(researchContext);
  const fingerprint = hashString(JSON.stringify({ context, q: questions.map((q) => [q.header, q.facts]), c: comparisons.map((c) => c.lines) }));
  return { context, respondents: profile.respondents, questions, comparisons, fingerprint };
}
