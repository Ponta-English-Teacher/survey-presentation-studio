import { parseCsv } from "../csv";
import { resolveQuestion } from "./detect";
import { answerLabel, describeValues } from "./describe";
import type {
  GroupComparison,
  GroupResult,
  OverrideMap,
  Question,
  QuestionAnalysis,
  SurveyDataset,
  SurveyProfile,
} from "./types";
import { isMissing, normalizeKey } from "./values";

export * from "./types";
export { isMissing, normalizeKey, parseNumber, splitSelections } from "./values";
export { summarizeNumbers, describeValues, answerLabel } from "./describe";
export { detectQuestionAuto, resolveQuestion } from "./detect";
export { inferTextOrdinal, numericScaleLevels } from "./ordinal";

// ── Building the dataset ──────────────────────────────────────────────────────

/**
 * Turns parsed CSV rows into a dataset with one Question per column.
 * Completely blank rows are removed (and counted). No column is ever dropped.
 * `overrides` are the student's manual corrections, keyed by original header.
 */
export function buildDataset(
  headers: string[],
  rows: Record<string, string>[],
  overrides: OverrideMap = {}
): SurveyDataset {
  const kept = rows.filter((row) => headers.some((h) => !isMissing(row[h])));
  const questions: Question[] = headers.map((header, index) => {
    const raw = kept.map((r) => r[header]);
    return {
      id: `q${index + 1}`,
      index,
      header,
      ...resolveQuestion(header, raw, overrides[header]),
    };
  });
  return { headers, rows: kept, blankRowsDropped: rows.length - kept.length, questions };
}

function findQuestion(dataset: SurveyDataset, ref: Question | string): Question {
  if (typeof ref !== "string") return ref;
  const q = dataset.questions.find((x) => x.id === ref || x.header === ref);
  if (!q) throw new Error(`Unknown question: ${ref}`);
  return q;
}

// ── Descriptive statistics ────────────────────────────────────────────────────

/** Describes one question across all respondents. */
export function describeQuestion(dataset: SurveyDataset, ref: Question | string): QuestionAnalysis {
  const question = findQuestion(dataset, ref);
  return describeValues(
    question,
    dataset.rows.map((r) => r[question.header])
  );
}

/** Describes EVERY question (metadata columns included, flagged by their type). */
export function describeSurvey(dataset: SurveyDataset): SurveyProfile {
  return {
    respondents: dataset.rows.length,
    blankRowsDropped: dataset.blankRowsDropped,
    questions: dataset.questions.map((q) => describeQuestion(dataset, q)),
  };
}

// ── Group comparison (pivot) ──────────────────────────────────────────────────

/**
 * Describes `target` separately for each answer group of `group`
 * (e.g. every question by gender, or every question by year).
 *
 * - Works for any combination: whatever the size of the differences, you get the table.
 * - `group` must be a single-choice or ordinal question. Groups are listed in
 *   scale order for ordinal questions, most frequent first otherwise.
 * - Every group shows the same answer options in the same order, with 0 for unchosen.
 * - Percentages inside a group use that group's own valid responses as the denominator.
 * - Respondents with no answer to `group` belong to no group; they are counted in `groupMissing`.
 */
export function compareGroups(
  dataset: SurveyDataset,
  groupRef: Question | string,
  targetRef: Question | string
): GroupComparison {
  const group = findQuestion(dataset, groupRef);
  const target = findQuestion(dataset, targetRef);
  if (group.type !== "single_choice" && group.type !== "ordinal") {
    throw new Error(
      `Cannot group by "${group.header}": grouping needs a single-choice or ordinal question (this one is ${group.type}).`
    );
  }

  const groupAnalysis = describeQuestion(dataset, group);
  if (groupAnalysis.stats.kind !== "categorical") throw new Error("Unexpected group statistics.");
  const groupLabels = groupAnalysis.stats.options.filter((o) => o.count > 0).map((o) => o.label);

  const overall = describeQuestion(dataset, target);
  const labelOrder =
    overall.stats.kind === "categorical" || overall.stats.kind === "multiple"
      ? overall.stats.options.map((o) => o.label)
      : undefined;

  const groups: GroupResult[] = groupLabels.map((label) => {
    const key = normalizeKey(label);
    const members = dataset.rows.filter((row) => {
      const l = answerLabel(group, row[group.header]);
      return l !== null && normalizeKey(l) === key;
    });
    return {
      label,
      size: members.length,
      analysis: describeValues(
        target,
        members.map((r) => r[target.header]),
        { labelOrder }
      ),
    };
  });

  return {
    group,
    target,
    respondents: dataset.rows.length,
    groupMissing: groupAnalysis.basis.missing + groupAnalysis.basis.invalid,
    groups,
  };
}

// ── Convenience ───────────────────────────────────────────────────────────────

/** CSV text → dataset + descriptive statistics for every question. */
export function analyzeSurveyCsv(
  text: string,
  overrides: OverrideMap = {}
): { dataset: SurveyDataset; profile: SurveyProfile } {
  const { headers, rows } = parseCsv(text);
  const dataset = buildDataset(headers, rows, overrides);
  return { dataset, profile: describeSurvey(dataset) };
}
