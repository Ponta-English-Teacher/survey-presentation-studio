/**
 * Presentation Builder (Phase 4) — "AI-supported presentation, student-owned interpretation".
 *
 * The plan is the single source of truth: the preview, the speaking points
 * and the Gamma/Felo prompt are all derived from it, so they never drift apart.
 * Evidence (charts and numbers) is never stored here; it is recalculated from
 * the data by the analysis engine using each slide's `ref`.
 */
import type { FindingRef } from "../explorer/findings";
import type { StatementKind } from "../presentation-coach/types";

export type SlideKind = "title" | "question" | "participants" | "finding" | "conclusion";

export interface TalkingPoint {
  id: string;
  kind: StatementKind;
  /** Current wording (the student may edit it). */
  text: string;
  /** Wording from the coach, to show "edited" and allow a reset. */
  original: string;
  /** Selected points are the ones the student plans to say. */
  selected: boolean;
}

export interface PlanSlide {
  /** Stable id: "title", "question", "conclusion", or "f:<finding id>". */
  id: string;
  kind: SlideKind;
  title: string;
  /** The finding whose chart and numbers appear on this slide. */
  ref?: FindingRef;
  /** On-slide text for slides without a chart (one line each). */
  content: string[];
  /** Suggested presentation structure, in speaking order. */
  structure: string[];
  /** "What You Can Say": possible talking points (not a script). */
  points: TalkingPoint[];
  /** The student's own comment (their idea, in their words). */
  comment: string;
  /** Where talking points came from: the AI coach, or the free practice coach. */
  pointsSource?: "coach" | "practice";
}

export interface PresentationPlan {
  title: string;
  slides: PlanSlide[];
  createdAt: string;
}

/** Slides that need an original student comment (substantive findings). */
export function needsComment(slide: PlanSlide): boolean {
  return slide.kind === "finding";
}

/** Slides that offer an (optional) comment box. */
export function hasCommentBox(slide: PlanSlide): boolean {
  return slide.kind === "finding" || slide.kind === "conclusion";
}

export const GUIDING_QUESTIONS = [
  "What surprised you?",
  "Was this result different from your expectations?",
  "Why do you think this result is interesting?",
  "What might explain this result?",
  "How does this relate to another finding?",
  "What would you like to investigate further?",
];
