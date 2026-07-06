"use client";

import Link from "next/link";
import type { NarrationReview } from "@/lib/review";
import SlideReviewCard from "./SlideReviewCard";

const FIDELITY_CONFIG = {
  faithful:           { label: "Faithful to blueprint",  cls: "bg-green-50 text-green-800 border-green-200" },
  partially_faithful: { label: "Partly faithful",        cls: "bg-yellow-50 text-yellow-800 border-yellow-200" },
  diverged:           { label: "Significant divergence", cls: "bg-red-50 text-red-800 border-red-200" },
};

interface Props {
  review: NarrationReview;
  onReupload: () => void;
  showUploadArea: boolean;
}

export default function ReviewView({ review, onReupload: _onReupload }: Props) {
  const fidConf = FIDELITY_CONFIG[review.overallFidelity];

  // Sort reviews by pdfPageNumber for consistent display
  const orderedReviews = [...review.slideReviews].sort(
    (a, b) => a.pdfPageNumber - b.pdfPageNumber
  );

  const hasWarnings =
    review.unmatchedBlueprintSlides.length > 0 ||
    orderedReviews.some(
      (r) =>
        r.matchConfidence === "low" ||
        r.matchConfidence === "unmatched" ||
        r.fidelity === "diverged" ||
        r.missingElements.length > 0
    );

  return (
    <div className="space-y-5">
      {/* Overall fidelity banner */}
      <div className={`rounded-xl border px-5 py-4 space-y-2 ${fidConf.cls}`}>
        <div className="flex items-center justify-between">
          <p className="text-sm font-semibold">{fidConf.label}</p>
          <span className="text-xs opacity-70">
            {orderedReviews.length} slide{orderedReviews.length !== 1 ? "s" : ""} reviewed
          </span>
        </div>
        <p className="text-sm leading-relaxed">{review.summary}</p>
      </div>

      {/* Warnings */}
      {hasWarnings && (
        <div className="bg-orange-50 border border-orange-200 rounded-xl px-5 py-4 space-y-2">
          <p className="text-sm font-semibold text-orange-800">Items to check</p>
          {review.unmatchedBlueprintSlides.length > 0 && (
            <p className="text-sm text-orange-700">
              Blueprint slides not found in PDF:{" "}
              <strong>{review.unmatchedBlueprintSlides.join(", ")}</strong>.
              If you removed these slides, that is fine — Stage 6 will skip them.
            </p>
          )}
          {orderedReviews.some(
            (r) => r.matchConfidence === "low" || r.matchConfidence === "unmatched"
          ) && (
            <p className="text-sm text-orange-700">
              One or more slides could not be matched confidently. Review the cards
              marked "Low confidence" or "No match found" below.
            </p>
          )}
        </div>
      )}

      {/* Slide review cards — in PDF page order */}
      <div className="space-y-3">
        {orderedReviews.map((slideReview) => {
          const snapshot = review.slideSnapshots.find(
            (s) => s.pdfPageNumber === slideReview.pdfPageNumber
          );
          return (
            <SlideReviewCard
              key={slideReview.pdfPageNumber}
              review={slideReview}
              snapshot={snapshot}
            />
          );
        })}
      </div>

      {/* Continue */}
      <div className="flex justify-end">
        <Link
          href="/notes"
          className="inline-flex items-center gap-2 px-5 py-2.5 bg-blue-600 text-white text-sm font-semibold rounded-lg hover:bg-blue-700 transition-colors"
        >
          Continue to Speaker Notes →
        </Link>
      </div>
    </div>
  );
}
