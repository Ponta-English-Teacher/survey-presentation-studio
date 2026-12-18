/**
 * Presentation Studio: target presentation length (3, 5, 7 or 10 minutes).
 *
 * Pure functions only (no network, no AI). Spoken English is planned at about
 * 100 words a minute. The length decides how many findings get a slide (the
 * most meaningful first) and how many words of narration each slide gets:
 * a short opening, the research question, the findings, and a conclusion.
 */
import type { AdviceFinding } from "../advice/types";
import type { Slide } from "./deck";

export const DURATIONS = [3, 5, 7, 10] as const;
export type Duration = (typeof DURATIONS)[number];
export const DEFAULT_DURATION: Duration = 5;
export const WORDS_PER_MINUTE = 100;

export const validDuration = (v: unknown): Duration =>
  DURATIONS.includes(v as Duration) ? (v as Duration) : DEFAULT_DURATION;
export const isDuration = (v: unknown): v is Duration =>
  DURATIONS.includes(v as Duration);

/** Finding / comparison slides that fit (besides title, research question and conclusion). */
export const CONTENT_SLIDES: Record<Duration, number> = { 3: 2, 5: 3, 7: 5, 10: 7 };

export const targetWords = (d: Duration) => d * WORDS_PER_MINUTE;

/** Spoken words in an English text. */
export function wordCount(text: string): number {
  return (text.trim().match(/[\p{L}\p{N}][\p{L}\p{N}'’.,%-]*/gu) ?? []).length;
}

/** "2:30" from a number of words at 100 words a minute. */
export function speakingTime(words: number): string {
  const seconds = Math.round((words / WORDS_PER_MINUTE) * 60);
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}

// ── Choosing the findings ────────────────────────────────────────────────────

export interface FindingCandidate {
  /** "finding": an AI finding (by index); "comparison": a chosen comparison without a finding. */
  kind: "finding" | "comparison";
  index: number;
  title: string;
  /** Lower is more important. */
  rank: number;
}

/**
 * The most meaningful findings first: those built on a comparison the
 * students chose or that they wrote their own narration for, then chosen
 * comparisons the AI did not discuss, then the other findings (the AI lists
 * its findings in order of interest, so their order is kept).
 */
export function rankFinding(
  f: AdviceFinding,
  chosen: boolean,
  ownNarration: boolean,
): number {
  if (chosen || ownNarration) return 0;
  if (f.kind === "hypothesis" || f.kind === "contrast" || f.kind === "comparison")
    return 2;
  return 3;
}

/** The candidates to keep for this length, in their original order, and those left out. */
export function selectForDuration(
  candidates: FindingCandidate[],
  duration: Duration,
): { keep: FindingCandidate[]; omitted: FindingCandidate[] } {
  const budget = CONTENT_SLIDES[duration];
  const order = candidates
    .map((c, n) => ({ c, n }))
    .sort((a, b) => a.c.rank - b.c.rank || a.n - b.n);
  const kept = new Set(order.slice(0, budget).map((x) => x.n));
  return {
    keep: candidates.filter((_, n) => kept.has(n)),
    omitted: candidates.filter((_, n) => !kept.has(n)),
  };
}

// ── Words for each slide ─────────────────────────────────────────────────────

export type SlideRole = "opening" | "question" | "finding" | "conclusion" | "other";

export function slideRole(slide: Slide, index: number, count: number): SlideRole {
  if (slide.layout === "title") return "opening";
  if (index === count - 1 && /^conclusions?$/i.test(slide.title.trim()))
    return "conclusion";
  if (slide.graph) return "finding";
  if (index <= 1 && /research question|about our survey/i.test(slide.title))
    return "question";
  return "other";
}

const WEIGHT: Record<SlideRole, number> = {
  opening: 0.5,
  question: 1,
  finding: 1.6,
  conclusion: 1.3,
  other: 1,
};

/** Target words for each slide so the whole narration takes about `duration` minutes. */
export function slideTargets(slides: Slide[], duration: Duration): number[] {
  const roles = slides.map((s, i) => slideRole(s, i, slides.length));
  const total = roles.reduce((t, r) => t + WEIGHT[r], 0) || 1;
  return roles.map((r) =>
    Math.max(15, Math.round((targetWords(duration) * WEIGHT[r]) / total / 5) * 5),
  );
}

export interface LengthEstimate {
  words: number;
  target: number;
  /** "short" / "long": more than 20% away from the target. */
  fit: "short" | "ok" | "long";
}

export function estimateLength(slides: Slide[], duration: Duration): LengthEstimate {
  const words = slides.reduce((t, s) => t + wordCount(s.narration), 0);
  const target = targetWords(duration);
  const fit = words < target * 0.8 ? "short" : words > target * 1.2 ? "long" : "ok";
  return { words, target, fit };
}
