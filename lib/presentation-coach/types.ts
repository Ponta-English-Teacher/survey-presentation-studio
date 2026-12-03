/**
 * AI Presentation Coach (Phase 3) — shared types.
 *
 * Educational aim: help students say as much as they reasonably can about the
 * people who answered their survey. Every number the coach may use comes from
 * the analysis engine (or from deterministic code in evidence.ts); the AI only
 * chooses, words and orders.
 */
import type { FindingRef } from "../explorer/findings";
import type { QuestionType } from "../engine";

// ── Request: everything the coach is allowed to know ──────────────────────────

export interface OptionSummary {
  label: string;
  count: number;
  /** Percent of valid answers (0–100, unrounded). */
  percent: number;
}

export interface NumericSummaryLite {
  n: number;
  mean: number;
  median: number;
  min: number;
  max: number;
}

/** Compact, serializable description of one question's results. */
export interface QuestionSummary {
  /** Engine question id ("q1", "q2", …). */
  id: string;
  header: string;
  type: QuestionType;
  /** Can be used to split respondents into groups (single choice / scale). */
  groupable: boolean;
  respondents: number;
  valid: number;
  /** Categorical / multiple: options. Scale questions keep scale order; others most frequent first. */
  options?: OptionSummary[];
  ordered?: boolean;
  /** Scale questions: "ranges" for number ranges (e.g. money brackets), otherwise "scale". */
  scaleKind?: "scale" | "ranges";
  multiple?: boolean;
  numeric?: NumericSummaryLite;
  /** Open-ended: a capped sample of the written answers. */
  responses?: string[];
  /** Engine fact sentences (exact numbers). */
  facts: string[];
  /** Deterministic extra facts (e.g. scale halves combined). */
  highlights: string[];
}

export interface GroupSummary {
  label: string;
  size: number;
  valid: number;
  options?: OptionSummary[];
  numeric?: NumericSummaryLite;
}

export interface ComparisonSummary {
  groupHeader: string;
  targetHeader: string;
  targetType: QuestionType;
  targetScaleKind?: "scale" | "ranges";
  multiple: boolean;
  groups: GroupSummary[];
}

/** One finding the student selected in the Data Explorer. */
export interface CoachFindingInput {
  /** Short key used in prompts: "F1", "F2", … (presentation order). */
  key: string;
  /** Data Explorer finding id. */
  id: string;
  ref: FindingRef;
  title: string;
  facts: string[];
  highlights: string[];
  /** Individual results: the question. */
  question?: QuestionSummary;
  /** Comparisons: the group-by-group results. */
  comparison?: ComparisonSummary;
}

export interface CoachContext {
  topic: string;
  researchQuestion: string;
  hypothesis: string;
}

export interface CoachRequest {
  context: CoachContext;
  respondents: number;
  /** Every substantive (non-metadata) question. */
  questions: QuestionSummary[];
  /** Student-selected findings, in the student's current order. */
  findings: CoachFindingInput[];
  /** Changes whenever the selections or their numbers change. */
  fingerprint: string;
}

// ── Response: what the coach gives back ──────────────────────────────────────

export type StatementKind = "observation" | "interpretation";

export interface CoachStatement {
  /** observation = what the data shows; interpretation = a possible explanation. */
  kind: StatementKind;
  text: string;
}

/** A. A result worth presenting (any question, selected or not). */
export interface RecommendedFinding {
  questionId: string;
  header: string;
  reason: string;
  /** The key number(s), quoted from the evidence. */
  keyEvidence: string;
}

/** B. What we can say about one selected finding. */
export interface TalkingPoints {
  findingId: string;
  title: string;
  statements: CoachStatement[];
}

/** C. An optional two-question comparison worth trying (calculated by the engine on request). */
export interface SuggestedComparison {
  group: string;
  target: string;
  reason: string;
}

/** D. One step of the recommended presentation story. */
export interface StoryStep {
  ref: FindingRef;
  findingId: string;
  title: string;
  /** e.g. "Introduce our respondents", "Main result". */
  role: string;
  note: string;
}

export interface CoachAdvice {
  source: "mock" | "ai";
  generatedAt: string;
  /** The request fingerprint this advice was written for (to detect stale advice). */
  fingerprint: string;
  overview: string;
  recommended: RecommendedFinding[];
  talkingPoints: TalkingPoints[];
  comparisons: SuggestedComparison[];
  story: { summary: string; steps: StoryStep[] };
  /** How many AI sentences were removed because they did not match the evidence. */
  removedStatements: number;
}

// ── Raw response (the shape the AI — or the mock — returns, before checking) ──

/** Item ids in raw responses: "F1"… for selected findings, "q3"… for questions. */
export interface RawCoachResponse {
  overview: string;
  recommendedFindings: { questionId: string; reason: string; keyEvidence: string }[];
  whatWeCanSay: { findingKey: string; statements: { kind: string; text: string }[] }[];
  suggestedComparisons: { groupQuestionId: string; targetQuestionId: string; reason: string }[];
  story: { summary: string; steps: { itemId: string; role: string; note: string }[] };
}
