"use client";

import { useState } from "react";
import type { SlideReview, SlideSnapshot } from "@/lib/review";

// ── Confidence badge ──────────────────────────────────────────────────────────

const CONFIDENCE_CONFIG = {
  high:      { label: "Matched",          cls: "bg-green-100 text-green-800"  },
  medium:    { label: "Likely match",     cls: "bg-yellow-100 text-yellow-800" },
  low:       { label: "Low confidence",   cls: "bg-orange-100 text-orange-800" },
  unmatched: { label: "No match found",   cls: "bg-red-100 text-red-800"       },
};

const FIDELITY_CONFIG = {
  faithful:           { label: "Faithful",          cls: "bg-green-50 text-green-700"  },
  partially_faithful: { label: "Partly faithful",   cls: "bg-yellow-50 text-yellow-700" },
  diverged:           { label: "Diverged",          cls: "bg-red-50 text-red-700"       },
  unmatched:          { label: "Unmatched",         cls: "bg-gray-100 text-gray-500"    },
};

// ── Boolean indicator ─────────────────────────────────────────────────────────

function BooleanIndicator({ value, label }: { value: boolean | null; label: string }) {
  if (value === null) return null;
  return (
    <div className="flex items-center gap-2">
      <span className={`text-[11px] font-bold ${value ? "text-green-600" : "text-red-500"}`}>
        {value ? "✓" : "✗"}
      </span>
      <span className="text-xs text-gray-700">{label}</span>
    </div>
  );
}

// ── Component ─────────────────────────────────────────────────────────────────

interface Props {
  review: SlideReview;
  snapshot: SlideSnapshot | undefined;
}

export default function SlideReviewCard({ review, snapshot }: Props) {
  const [expanded, setExpanded] = useState(false);

  const confConf = CONFIDENCE_CONFIG[review.matchConfidence];
  const fidConf  = FIDELITY_CONFIG[review.fidelity];

  const isWarning =
    review.matchConfidence === "low" ||
    review.matchConfidence === "unmatched" ||
    review.fidelity === "diverged" ||
    review.missingElements.length > 0 ||
    review.narrationNeedsAdjustment;

  return (
    <div
      className={`rounded-xl border overflow-hidden ${
        isWarning ? "border-orange-200" : "border-gray-200"
      }`}
    >
      {/* Accent strip */}
      <div
        className={`h-1 ${
          review.matchConfidence === "unmatched"
            ? "bg-red-400"
            : review.fidelity === "diverged"
            ? "bg-orange-400"
            : review.fidelity === "partially_faithful"
            ? "bg-yellow-400"
            : "bg-green-400"
        }`}
      />

      {/* Header */}
      <button
        className="w-full text-left bg-white px-4 py-4"
        onClick={() => setExpanded((v) => !v)}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-3 min-w-0">
            <span className="flex-shrink-0 w-6 h-6 rounded-full bg-gray-100 text-[11px] font-bold text-gray-500 flex items-center justify-center">
              {review.pdfPageNumber}
            </span>
            <div className="min-w-0">
              <p className="text-[15px] font-semibold text-gray-900 leading-snug">
                {snapshot?.detectedTitle || `Slide ${review.pdfPageNumber}`}
              </p>
              <p className="text-xs text-gray-500 mt-0.5">
                {review.matchedBlueprintSlideNumber !== null
                  ? `Matched to Blueprint Slide ${review.matchedBlueprintSlideNumber}`
                  : "No blueprint match"}
              </p>
            </div>
          </div>
          <div className="flex-shrink-0 flex items-center gap-1.5 flex-wrap justify-end mt-0.5">
            <span className={`text-[10px] px-2 py-0.5 rounded-full font-semibold ${confConf.cls}`}>
              {confConf.label}
            </span>
            {review.matchConfidence !== "unmatched" && (
              <span className={`text-[10px] px-2 py-0.5 rounded-full font-semibold ${fidConf.cls}`}>
                {fidConf.label}
              </span>
            )}
            <span className="text-[11px] text-gray-400 ml-1">{expanded ? "▲" : "▼"}</span>
          </div>
        </div>

        {/* Passive warning summary in collapsed state */}
        {isWarning && !expanded && (
          <div className="mt-2 ml-9">
            {review.matchConfidence === "unmatched" && (
              <p className="text-xs text-red-600 font-medium">
                This slide could not be matched to any blueprint slide. Check the slide manually.
              </p>
            )}
            {review.matchConfidence === "low" && (
              <p className="text-xs text-orange-600 font-medium">
                Low-confidence match — please verify this is correct.
              </p>
            )}
            {review.missingElements.length > 0 && (
              <p className="text-xs text-orange-700">
                Missing: {review.missingElements.join(", ")}
              </p>
            )}
            {review.narrationNeedsAdjustment && (
              <p className="text-xs text-amber-700">
                Draft narration may need adjustment.
              </p>
            )}
          </div>
        )}
      </button>

      {/* Expanded content */}
      {expanded && (
        <div className="border-t border-gray-100 divide-y divide-gray-100">
          {/* What the slide shows */}
          {snapshot && (
            <div className="px-5 py-4 bg-gray-50">
              <p className="text-[10px] font-semibold text-gray-400 uppercase tracking-wider mb-2">
                What the slide shows
              </p>
              <p className="text-sm text-gray-700 leading-relaxed">{snapshot.visualSummary}</p>
              {snapshot.detectedChartType && (
                <p className="text-xs text-gray-500 mt-1">
                  Chart: {snapshot.detectedChartType}
                  {snapshot.detectedChartLabels.length > 0
                    ? ` — ${snapshot.detectedChartLabels.join(", ")}`
                    : ""}
                </p>
              )}
            </div>
          )}

          {/* Match reason */}
          <div className="px-5 py-4 bg-white">
            <p className="text-[10px] font-semibold text-gray-400 uppercase tracking-wider mb-1">
              Match reason
            </p>
            <p className="text-sm text-gray-700">{review.matchReason}</p>
          </div>

          {/* Evaluation (only for matched slides) */}
          {review.matchConfidence !== "unmatched" && (
            <div className="px-5 py-4 bg-white space-y-2">
              <p className="text-[10px] font-semibold text-gray-400 uppercase tracking-wider mb-2">
                Evaluation
              </p>
              <BooleanIndicator value={review.purposePreserved} label="Purpose preserved" />
              <BooleanIndicator value={review.keyMessageClear} label="Key message clear" />
              <BooleanIndicator value={review.chartAdequate}   label="Chart communicates the finding" />

              {review.missingElements.length > 0 && (
                <div className="pt-1">
                  <p className="text-[11px] font-semibold text-orange-700 mb-1">Missing elements:</p>
                  <ul className="space-y-0.5">
                    {review.missingElements.map((item, i) => (
                      <li key={i} className="text-xs text-gray-700 flex gap-1.5">
                        <span className="text-orange-400 flex-shrink-0">•</span>
                        {item}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          )}

          {/* Narration guidance */}
          {review.narrationNeedsAdjustment && review.adjustmentGuidance && (
            <div className="px-5 py-4 bg-amber-50/60">
              <p className="text-[10px] font-semibold text-amber-600 uppercase tracking-wider mb-1">
                Narration adjustment needed
              </p>
              <p className="text-sm text-gray-800 leading-relaxed">
                {review.adjustmentGuidance}
              </p>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
