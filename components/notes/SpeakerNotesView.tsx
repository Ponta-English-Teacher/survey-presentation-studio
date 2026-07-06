"use client";

import { useState } from "react";
import type { SpeakerNote } from "@/lib/speaker-notes";
import type { PresentationBlueprint } from "@/lib/blueprint";
import type { NarrationReview, SlideReview } from "@/lib/review";
import CoachSlideCard from "./NoteCard";

const WPM = 110;

function totalEstimatedSeconds(notes: SpeakerNote[]): number {
  return notes.reduce((acc, note) => {
    const text = note.editedNarration ?? note.aiNarration;
    const words = text.trim().split(/\s+/).filter(Boolean).length;
    return acc + Math.round((words / WPM) * 60);
  }, 0);
}

function formatTotalDuration(secs: number): string {
  const m = Math.floor(secs / 60);
  const s = secs % 60;
  if (m === 0) return `~${s} sec`;
  if (s === 0) return `~${m} min`;
  return `~${m} min ${s} sec`;
}

function isFocusReview(r: SlideReview): boolean {
  return (
    r.fidelity === "diverged" ||
    r.fidelity === "partially_faithful" ||
    r.narrationNeedsAdjustment === true ||
    r.matchConfidence === "low" ||
    r.matchConfidence === "unmatched"
  );
}

interface Props {
  notes: SpeakerNote[];
  blueprint: PresentationBlueprint;
  review: NarrationReview;
  onEdit: (pdfPageNumber: number, value: string) => void;
  onRegenerateRequest: () => void;
  showRegenerateWarning: boolean;
  onRegenerateConfirm: () => void;
  onRegenerateCancel: () => void;
  generating: boolean;
  saveStatus: "saved" | "saving" | null;
}

export default function CoachView({
  notes,
  blueprint,
  review,
  onEdit,
  onRegenerateRequest,
  showRegenerateWarning,
  onRegenerateConfirm,
  onRegenerateCancel,
  generating,
  saveStatus,
}: Props) {
  const [allCopied, setAllCopied] = useState(false);

  const orderedNotes = [...notes].sort((a, b) => a.pdfPageNumber - b.pdfPageNumber);

  // Focus slides: derived from Stage 5 review data — no new AI call
  const focusSet = new Set(
    review.slideReviews.filter(isFocusReview).map((r) => r.pdfPageNumber)
  );
  const focusPageNumbers = orderedNotes
    .map((n) => n.pdfPageNumber)
    .filter((p) => focusSet.has(p));

  const totalSeconds = totalEstimatedSeconds(orderedNotes);

  function handleCopyAll() {
    const text = orderedNotes
      .map(
        (n) =>
          `--- Slide ${n.pdfPageNumber} ---\n${n.editedNarration ?? n.aiNarration}`
      )
      .join("\n\n");
    navigator.clipboard.writeText(text).then(() => {
      setAllCopied(true);
      setTimeout(() => setAllCopied(false), 2000);
    });
  }

  return (
    <div className="space-y-5">
      {/* Summary header */}
      <div className="bg-white border border-gray-200 rounded-xl px-5 py-4 space-y-2">
        <div className="flex items-start justify-between gap-4 flex-wrap">
          <div className="space-y-0.5">
            <p className="text-sm font-semibold text-gray-800">
              {orderedNotes.length} slide{orderedNotes.length !== 1 ? "s" : ""}
              {" · "}
              {formatTotalDuration(totalSeconds)} total
              {focusPageNumbers.length > 0 && (
                <span className="text-amber-600">
                  {" · "}
                  {focusPageNumbers.length} slide
                  {focusPageNumbers.length !== 1 ? "s" : ""} to focus
                </span>
              )}
            </p>
            {saveStatus && (
              <p
                className={`text-xs ${
                  saveStatus === "saved" ? "text-green-600" : "text-gray-400"
                }`}
              >
                {saveStatus === "saved" ? "All edits saved ✓" : "Saving…"}
              </p>
            )}
          </div>
          <button
            onClick={handleCopyAll}
            className={`flex-shrink-0 text-xs font-semibold px-3 py-1.5 rounded-lg transition-colors ${
              allCopied
                ? "bg-green-100 text-green-700"
                : "bg-blue-50 text-blue-700 hover:bg-blue-100"
            }`}
          >
            {allCopied ? "Copied!" : "Copy all notes"}
          </button>
        </div>
        <p className="text-xs text-gray-500">
          Edit notes directly — they save automatically. Use "Hide tips" on each
          slide to focus on rehearsal.
        </p>
      </div>

      {/* Practice priority banner */}
      {focusPageNumbers.length > 0 && (
        <div className="bg-amber-50 border border-amber-200 rounded-xl px-5 py-4 space-y-1">
          <p className="text-sm font-semibold text-amber-800">
            Extra practice recommended
          </p>
          <p className="text-sm text-amber-700">
            Slide{focusPageNumbers.length !== 1 ? "s" : ""}{" "}
            <strong>{focusPageNumbers.join(", ")}</strong>{" "}
            {focusPageNumbers.length !== 1 ? "differ" : "differs"} from the
            original plan or required narration adjustments. Rehearse{" "}
            {focusPageNumbers.length !== 1 ? "these" : "this"} a few extra times.
          </p>
        </div>
      )}

      {/* Slide cards */}
      <div className="space-y-4">
        {orderedNotes.map((note) => {
          const blueprintSlide =
            note.matchedBlueprintSlideNumber !== null
              ? blueprint.slides.find(
                  (s) => s.slideNumber === note.matchedBlueprintSlideNumber
                )
              : undefined;
          const slideReview = review.slideReviews.find(
            (r) => r.pdfPageNumber === note.pdfPageNumber
          );
          return (
            <CoachSlideCard
              key={note.pdfPageNumber}
              note={note}
              blueprintSlide={blueprintSlide}
              slideReview={slideReview}
              isFocus={focusSet.has(note.pdfPageNumber)}
              onEdit={onEdit}
            />
          );
        })}
      </div>

      {/* Regenerate section */}
      <div className="border border-gray-200 rounded-xl bg-white px-5 py-4">
        {showRegenerateWarning ? (
          <div className="space-y-3">
            <p className="text-sm font-semibold text-gray-800">
              Regenerate speaker notes?
            </p>
            <p className="text-xs text-gray-600">
              You have edited notes. Regenerating will replace all your edits
              with new AI-generated text. This cannot be undone.
            </p>
            <div className="flex items-center gap-3">
              <button
                onClick={onRegenerateConfirm}
                disabled={generating}
                className="text-sm font-semibold px-4 py-2 bg-red-600 text-white rounded-lg hover:bg-red-700 transition-colors disabled:opacity-40"
              >
                Yes, regenerate
              </button>
              <button
                onClick={onRegenerateCancel}
                className="text-sm font-medium text-gray-500 hover:text-gray-700 transition-colors"
              >
                Cancel
              </button>
            </div>
          </div>
        ) : (
          <div className="flex items-center justify-between">
            <div>
              <p className="text-xs font-medium text-gray-600">
                Not happy with the notes?
              </p>
              <p className="text-xs text-gray-400">
                Regenerating will replace the AI-generated narration and tips.
              </p>
            </div>
            <button
              onClick={onRegenerateRequest}
              disabled={generating}
              className="text-sm font-medium text-gray-500 hover:text-gray-700 transition-colors disabled:opacity-40"
            >
              Regenerate →
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
