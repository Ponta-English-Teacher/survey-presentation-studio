/**
 * AI Presentation Advice — one request about the whole survey.
 *
 * The app calculates every number (all questions + automatic comparisons);
 * the AI finds what is interesting, connects results across questions and to
 * the research question, and suggests what students could say.
 */
import type { CoachContext, ComparisonSummary, QuestionSummary } from "../presentation-coach/types";
import type { GroupSpec } from "./comparisons";

export interface AdviceComparison {
  /** "C1", "C2", … */
  id: string;
  groupHeader: string;
  targetHeader: string;
  groups: GroupSpec[];
  /** Largest difference between groups (percentage points, size-weighted). */
  score: number;
  summary: ComparisonSummary;
  /** Exact results as text lines (counts, percentages, averages per group). */
  lines: string[];
  /** The students chose this comparison themselves in the Data Explorer. */
  chosen?: boolean;
}

export interface AdviceRequest {
  context: CoachContext;
  respondents: number;
  /** Every substantive question (written answers included, numbered R1, R2, …). */
  questions: QuestionSummary[];
  comparisons: AdviceComparison[];
  fingerprint: string;
  /** Preview-only testing: compare models (ignored in production). */
  model?: string;
}

export type FindingKind = "contrast" | "comparison" | "tendency" | "unexpected" | "hypothesis" | "written";

export interface AdviceStatement {
  kind: "observation" | "interpretation";
  text: string;
}

export interface WrittenEvidence {
  questionId: string;
  question: string;
  theme: string;
  /** How many written answers express this theme (counted by the app), out of `total`. */
  count: number;
  total: number;
  quotes: string[];
}

export interface AdviceFinding {
  title: string;
  kind: FindingKind;
  evidence: string[];
  whatWeCanSay: AdviceStatement[];
  discussion: string[];
  /** Graphs to show: question ids ("q3") and comparison ids ("C2"). */
  graphs: string[];
  written: WrittenEvidence | null;
}

export interface AdviceResult {
  source: "ai" | "mock";
  model: string;
  generatedAt: string;
  fingerprint: string;
  overview: string;
  hypothesis: {
    verdict: "supported" | "partly supported" | "not supported" | "mixed" | "cannot be evaluated" | "no hypothesis";
    explanation: string;
  };
  findings: AdviceFinding[];
  /** Comparisons the app calculated (so graphs can be redrawn exactly). */
  comparisons: { id: string; groupHeader: string; targetHeader: string; groups: GroupSpec[] }[];
  /** Sentences removed because their numbers did not match the data (for checking quality). */
  removed: { where: string; text: string; reason: string }[];
  usage?: { inputTokens: number; outputTokens: number };
}

/** Raw shape returned by the AI (before checking). */
export interface RawAdvice {
  overview: string;
  hypothesis: { verdict: string; explanation: string };
  findings: {
    title: string;
    kind: string;
    evidence: string[];
    whatWeCanSay: { kind: string; text: string }[];
    discussion: string[];
    graphs: string[];
    writtenAnswers: { questionId: string; theme: string; responseIds: string[] } | null;
  }[];
}
