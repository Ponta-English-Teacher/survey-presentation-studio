// ── Stage 5: extracted from one PDF page via vision model ────────────────────

export interface SlideSnapshot {
  pdfPageNumber: number;
  detectedTitle: string;
  visibleText: string;
  detectedChartType: string | null;
  detectedChartLabels: string[];
  visualSummary: string;
}

// ── Stage 5: per-slide matching + evaluation ──────────────────────────────────

export interface SlideReview {
  pdfPageNumber: number;
  matchedBlueprintSlideNumber: number | null;
  matchConfidence: "high" | "medium" | "low" | "unmatched";
  matchReason: string;
  // null when matchConfidence === "unmatched"
  purposePreserved: boolean | null;
  keyMessageClear: boolean | null;
  chartAdequate: boolean | null;          // null for non-chart slides and unmatched
  missingElements: string[];
  narrationNeedsAdjustment: boolean;
  adjustmentGuidance: string;             // empty string when no adjustment needed
  fidelity: "faithful" | "partially_faithful" | "diverged" | "unmatched";
}

// ── Stage 5 output ────────────────────────────────────────────────────────────

export interface NarrationReview {
  overallFidelity: "faithful" | "partially_faithful" | "diverged";
  summary: string;
  slideSnapshots: SlideSnapshot[];        // ordered by pdfPageNumber
  slideReviews: SlideReview[];            // ordered by pdfPageNumber
  unmatchedBlueprintSlides: number[];     // blueprint slide numbers absent from PDF
}
