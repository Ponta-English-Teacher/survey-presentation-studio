import type { BaseAnalysis } from "./csv";
import type { CoachRec } from "./coach";
import type { ResearchContext } from "./research-context";
import type { PresentationBlueprint } from "./blueprint";
import type { NarrationReview } from "./review";
import type { SpeakerNotes } from "./speaker-notes";
import type { OverrideMap } from "./engine/types";
import type { SelectedFinding } from "./explorer/findings";
import type { AdviceResult } from "./advice/types";
import type { NarrationWork } from "./advice/narration";
import type { ChosenComparison, DisplaySetting } from "./advice/comparisons";
import type { Deck } from "./studio/deck";

// The subset of session state that can be serialized to localStorage.
// Derived values (allPivots, findings) are excluded — they are recomputed
// from these stored fields.
// PDF images are NOT stored — only the extracted text/metadata from NarrationReview.
export interface SessionStorable {
  base: BaseAnalysis | null;
  fileName: string;
  causeColumns: string[];
  resultColumns: string[];
  selectedIds: string[];
  recommendedOrder: string[];              // ordered finding IDs from coach stage
  coachRec: CoachRec | null;              // raw AI recommendation (cached)
  researchContext: ResearchContext;
  blueprint: PresentationBlueprint | null; // Stage 4 blueprint (cached)
  review: NarrationReview | null;          // Stage 5 review (cached)
  speakerNotes: SpeakerNotes | null;       // Stage 6 speaker notes (cached)
  // Phase 2 — analysis engine
  overrides?: OverrideMap;                 // manual question-type corrections
  selectedFindings?: SelectedFinding[];    // Data Explorer selections, in presentation order
  // AI Presentation Advice (whole survey)
  advice?: AdviceResult | null;
  /** "Develop Your Narration" work, by finding number. */
  narrations?: Record<string, NarrationWork>;
  /** Comparisons the students chose for the AI advice. */
  chosenComparisons?: ChosenComparison[];
  /** Comparisons the students saved in the Data Explorer. */
  savedComparisons?: ChosenComparison[];
  /** Graph settings per comparison. */
  comparisonDisplays?: Record<string, DisplaySetting>;
  /** Presentation Studio slides. */
  presentation?: Deck | null;
}

export const STORAGE_KEY = "survey-session-v7";

/** Identifies a dataset (file name, columns and row count), to notice when another tab loads a different one. */
export function datasetIdentity(base: { headers: string[]; rows: unknown[] } | null | undefined, fileName = ""): string {
  return base ? JSON.stringify([fileName, base.headers, base.rows.length]) : "";
}

export function loadStoredSession(): SessionStorable | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    return JSON.parse(raw) as SessionStorable;
  } catch {
    return null;
  }
}

export function storeSession(state: SessionStorable): void {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Storage unavailable (private browsing, quota exceeded)
  }
}

export function clearStoredSession(): void {
  if (typeof window === "undefined") return;
  try {
    localStorage.removeItem(STORAGE_KEY);
  } catch {}
}
