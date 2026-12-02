/**
 * Phase 1 data-processing engine — shared types.
 *
 * Design rules:
 *  - Every column becomes a Question. Nothing is dropped because of how few or
 *    how many distinct answers it has, or how "interesting" its result is.
 *  - All numbers are computed here, deterministically. AI never calculates.
 *  - Every percentage states its denominator (see ResponseBasis / OptionCount).
 */

export type QuestionType =
  | "single_choice"
  | "multiple_choice"
  | "ordinal"
  | "numeric"
  | "open_ended"
  | "metadata";

/** "manual" = the student set the type, so there is nothing to double-check. */
export type DetectionConfidence = "high" | "medium" | "low" | "manual";

/** Character that separates selections in a multiple-selection answer. */
export type SelectionDelimiter = "," | ";" | "|" | "、";

export type OrderSource =
  | "scale_template" // e.g. Strongly disagree … Strongly agree
  | "numeric_ranges" // e.g. Less than ¥5,000 … More than ¥20,000
  | "numeric_codes" // e.g. 1–5 rating
  | "manual"
  | "unknown"; // ordinal requested but no order could be inferred

/** Student corrections, keyed by the ORIGINAL column header. */
export interface QuestionOverride {
  type?: QuestionType;
  /** multiple_choice: which character separates selections. */
  delimiter?: SelectionDelimiter;
  /**
   * multiple_choice: the full list of answer options. Needed when an option
   * itself contains the delimiter (e.g. "Fast food, snacks").
   */
  options?: string[];
  /** ordinal: the answer labels from lowest to highest. */
  ordinalOrder?: string[];
}
export type OverrideMap = Record<string, QuestionOverride>;

export interface Detection {
  confidence: DetectionConfidence;
  /** True when the student should confirm or correct the detected type. */
  needsReview: boolean;
  /** Plain-English reasons, suitable for showing next to the question. */
  reasons: string[];
  /** Other types that are plausible for this column. */
  alternatives: QuestionType[];
}

export interface Question {
  /** Stable within one CSV: "q1", "q2", … by column position. */
  id: string;
  index: number;
  /** Original column header. Always use this for data lookups. */
  header: string;
  type: QuestionType;
  detection: Detection;
  /** multiple_choice only. */
  delimiter?: SelectionDelimiter;
  /** multiple_choice only: manually declared options (may contain delimiters). */
  options?: string[];
  /** ordinal only: labels from lowest to highest. */
  ordinalOrder?: string[];
  /** ordinal only. */
  orderSource?: OrderSource;
  /** ordinal only: answers are numbers (e.g. 1–5), so mean etc. are meaningful. */
  numericCoded?: boolean;
}

/** How many people answered, and how many did not. */
export interface ResponseBasis {
  /** Everyone in the (non-blank) data, or in the group being described. */
  respondents: number;
  /** Respondents with a usable answer to this question. */
  valid: number;
  /** Respondents who left it blank (or wrote N/A). */
  missing: number;
  /** Answers present but unusable for this question type (e.g. text in a numeric question). */
  invalid: number;
}

export interface OptionCount {
  label: string;
  /** Number of respondents who gave / selected this answer. */
  count: number;
  /** Percent of VALID responses (0–100, unrounded). */
  percent: number;
  /** Percent of ALL respondents, including those who skipped (0–100, unrounded). */
  percentOfRespondents: number;
}

export interface NumericSummary {
  n: number;
  min: number;
  max: number;
  mean: number;
  median: number;
  /** Sample standard deviation; null when n < 2. */
  sd: number | null;
  q1: number;
  q3: number;
  sum: number;
}

export interface CategoricalStats {
  kind: "categorical";
  /** True for ordinal questions: `options` follows the scale order. */
  ordered: boolean;
  orderSource?: OrderSource;
  /** single_choice: most frequent first. ordinal: scale order, incl. unchosen levels. */
  options: OptionCount[];
  /** Most frequent answer(s); several when tied. Empty if nobody answered. */
  modes: string[];
  /** ordinal only: middle answer; lower ≠ upper when the middle falls between two levels. */
  median?: { lower: string; upper: string };
  /** ordinal with numeric codes only: summary of the numeric answers. */
  codedSummary?: NumericSummary | null;
}

export interface MultipleStats {
  kind: "multiple";
  delimiter: SelectionDelimiter;
  /**
   * Respondents selecting each option. Percentages are out of valid respondents
   * and therefore add up to more than 100%.
   */
  options: OptionCount[];
  totalSelections: number;
  /** Average number of options ticked, among valid respondents. */
  meanSelectionsPerRespondent: number | null;
}

export interface NumericStats {
  kind: "numeric";
  summary: NumericSummary | null;
  valueCounts: { value: number; count: number }[];
  /** Answers that could not be read as numbers. */
  invalidResponses: string[];
}

export interface OpenEndedStats {
  kind: "open_ended";
  /** Every valid response, in CSV order, ready to quote. */
  responses: string[];
  distinct: number;
  /** Tally of identical responses, most frequent first. */
  responseCounts: OptionCount[];
}

export interface MetadataStats {
  kind: "metadata";
  distinct: number;
  /** First and last values in CSV order (useful for timestamps). */
  first?: string;
  last?: string;
}

export type QuestionStats =
  | CategoricalStats
  | MultipleStats
  | NumericStats
  | OpenEndedStats
  | MetadataStats;

export interface QuestionAnalysis {
  question: Question;
  basis: ResponseBasis;
  stats: QuestionStats;
}

export interface SurveyDataset {
  headers: string[];
  /** Rows with at least one answer. Completely blank rows are removed. */
  rows: Record<string, string>[];
  blankRowsDropped: number;
  questions: Question[];
}

export interface SurveyProfile {
  respondents: number;
  blankRowsDropped: number;
  /** One entry for EVERY column, in CSV order. Metadata columns are included but flagged by type. */
  questions: QuestionAnalysis[];
}

export interface GroupResult {
  label: string;
  /** Respondents in this group. */
  size: number;
  /** The target question described for this group only; basis.respondents === size. */
  analysis: QuestionAnalysis;
}

export interface GroupComparison {
  group: Question;
  target: Question;
  respondents: number;
  /** Respondents with no usable answer to the grouping question (not in any group). */
  groupMissing: number;
  groups: GroupResult[];
}
