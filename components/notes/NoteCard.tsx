"use client";

import { useRef, useEffect, useState, useCallback } from "react";
import type { SpeakerNote } from "@/lib/speaker-notes";
import type { SlideBlueprint } from "@/lib/blueprint";
import type { SlideReview } from "@/lib/review";

const WPM = 110;

function estimateSeconds(text: string): number {
  const words = text.trim().split(/\s+/).filter(Boolean).length;
  return Math.round((words / WPM) * 60);
}

function formatDuration(secs: number): string {
  const m = Math.floor(secs / 60);
  const s = secs % 60;
  if (m === 0) return `~${s}s`;
  if (s === 0) return `~${m}m`;
  return `~${m}m ${s}s`;
}

interface Props {
  note: SpeakerNote;
  blueprintSlide: SlideBlueprint | undefined;
  slideReview: SlideReview | undefined;
  isFocus: boolean;
  onEdit: (pdfPageNumber: number, value: string) => void;
}

export default function CoachSlideCard({
  note,
  blueprintSlide,
  slideReview,
  isFocus,
  onEdit,
}: Props) {
  const [guidanceVisible, setGuidanceVisible] = useState(true);
  const [copied, setCopied] = useState(false);
  const [copiedOriginal, setCopiedOriginal] = useState(false);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  const copyText = useCallback((text: string, setter: (v: boolean) => void) => {
    navigator.clipboard.writeText(text).then(() => {
      setter(true);
      setTimeout(() => setter(false), 2000);
    });
  }, []);

  const displayText = note.editedNarration ?? note.aiNarration;
  const isEdited = note.editedNarration !== null;
  const estimatedSeconds = estimateSeconds(displayText);

  // Auto-resize textarea whenever content changes
  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = el.scrollHeight + "px";
  }, [displayText]);

  const hasReviewNote =
    slideReview?.narrationNeedsAdjustment === true &&
    slideReview.adjustmentGuidance.length > 0;

  return (
    <div
      className={`rounded-xl border overflow-hidden bg-white ${
        isFocus ? "border-amber-300" : "border-gray-200"
      }`}
    >
      {/* Header */}
      <div
        className={`px-5 py-4 flex items-start justify-between gap-4 ${
          isFocus ? "bg-amber-50" : "bg-white"
        }`}
      >
        <div className="flex items-start gap-3 min-w-0">
          <span className="flex-shrink-0 w-8 h-8 rounded-full bg-blue-100 text-sm font-bold text-blue-700 flex items-center justify-center">
            {note.pdfPageNumber}
          </span>
          <div className="min-w-0">
            <p className="text-[15px] font-semibold text-gray-900 leading-snug">
              {blueprintSlide?.slideTitle ?? `Slide ${note.pdfPageNumber}`}
            </p>
            {blueprintSlide?.keyMessage && (
              <p className="text-xs text-gray-500 mt-0.5 leading-relaxed">
                {blueprintSlide.keyMessage}
              </p>
            )}
          </div>
        </div>

        <div className="flex items-center gap-2 flex-shrink-0">
          {isFocus && (
            <span className="text-xs font-semibold bg-amber-100 text-amber-700 px-2 py-0.5 rounded-full">
              Focus
            </span>
          )}
          <span className="text-xs text-gray-400 font-medium tabular-nums">
            {formatDuration(estimatedSeconds)}
          </span>
          <button
            onClick={() => setGuidanceVisible((v) => !v)}
            className="text-xs text-gray-400 hover:text-gray-600 transition-colors underline underline-offset-2 ml-1"
          >
            {guidanceVisible ? "Hide tips" : "Show tips"}
          </button>
        </div>
      </div>

      {/* Body: notes column + optional guidance column */}
      <div
        className={`border-t border-gray-100 ${
          guidanceVisible ? "md:grid md:grid-cols-3" : ""
        }`}
      >
        {/* Notes */}
        <div
          className={`px-5 py-4 ${
            guidanceVisible ? "md:col-span-2 md:border-r md:border-gray-100" : ""
          }`}
        >
          <div className="flex items-center justify-between mb-2">
            <span className="text-[11px] font-semibold text-gray-400 uppercase tracking-wide">
              Your Notes{isEdited && <span className="ml-1.5 text-blue-500 normal-case font-medium">· Edited</span>}
            </span>
            <div className="flex items-center gap-2">
              {isEdited && (
                <button
                  onClick={() => copyText(note.aiNarration, setCopiedOriginal)}
                  className={`text-[11px] font-medium px-2 py-0.5 rounded transition-colors ${
                    copiedOriginal
                      ? "bg-green-100 text-green-700"
                      : "text-gray-400 hover:text-gray-600"
                  }`}
                >
                  {copiedOriginal ? "Copied!" : "Copy AI original"}
                </button>
              )}
              <button
                onClick={() => copyText(displayText, setCopied)}
                className={`text-[11px] font-semibold px-2 py-0.5 rounded transition-colors ${
                  copied
                    ? "bg-green-100 text-green-700"
                    : "bg-gray-100 text-gray-600 hover:bg-gray-200"
                }`}
              >
                {copied ? "Copied!" : "Copy"}
              </button>
            </div>
          </div>
          <textarea
            ref={textareaRef}
            value={displayText}
            onChange={(e) => onEdit(note.pdfPageNumber, e.target.value)}
            className="w-full text-sm text-gray-800 leading-relaxed bg-gray-50 rounded-lg p-3 border border-gray-200 focus:outline-none focus:ring-2 focus:ring-blue-200 focus:border-blue-300 transition-colors resize-none"
            style={{ minHeight: "120px" }}
          />
        </div>

        {/* Guidance: tips + review note */}
        {guidanceVisible && (
          <div className="px-5 py-4 bg-gray-50 border-t border-gray-100 md:border-t-0 space-y-4">
            {note.tips.length > 0 && (
              <div>
                <p className="text-[11px] font-semibold text-gray-400 uppercase tracking-wide mb-2">
                  Presentation Tips
                </p>
                <ul className="space-y-2">
                  {note.tips.map((tip, i) => (
                    <li key={i} className="flex items-start gap-2">
                      <span className="flex-shrink-0 text-blue-400 mt-0.5">•</span>
                      <span className="text-xs text-gray-700 leading-relaxed">{tip}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {hasReviewNote && (
              <div
                className={
                  note.tips.length > 0 ? "pt-3 border-t border-gray-200" : ""
                }
              >
                <p className="text-[11px] font-semibold text-amber-600 uppercase tracking-wide mb-1">
                  Review Note
                </p>
                <p className="text-xs text-amber-700 leading-relaxed">
                  {slideReview!.adjustmentGuidance}
                </p>
              </div>
            )}

            {note.tips.length === 0 && !hasReviewNote && (
              <p className="text-xs text-gray-400 italic">No tips for this slide.</p>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
