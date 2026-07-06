"use client";

import Link from "next/link";
import type { PresentationFinding } from "@/lib/findings";
import type { CoachRec } from "@/lib/coach";

// ── Props ─────────────────────────────────────────────────────────────────────

interface Props {
  findings: PresentationFinding[];
  coachRec: CoachRec;
  orderedIds: string[];         // current student-edited order
  onSetOrder: (ids: string[]) => void;
  onRegenerate: () => void;
  generating: boolean;
}

// ── Helpers ───────────────────────────────────────────────────────────────────

function moveItem(arr: string[], fromIndex: number, toIndex: number): string[] {
  const next = [...arr];
  const [item] = next.splice(fromIndex, 1);
  next.splice(toIndex, 0, item);
  return next;
}

// ── Component ─────────────────────────────────────────────────────────────────

export default function CoachView({
  findings,
  coachRec,
  orderedIds,
  onSetOrder,
  onRegenerate,
  generating,
}: Props) {
  const findingById = new Map(findings.map((f) => [f.id, f]));

  // Build the "not in recommended order" list from all findings
  const orderedSet = new Set(orderedIds);
  const otherFindings = findings.filter((f) => !orderedSet.has(f.id));

  // Build a map from findingId → AI skip reason
  const skipReasonById = new Map(coachRec.skipped.map((s) => [s.findingId, s.reason]));

  // Build a map from findingId → AI display title (for recommended items)
  const displayTitleById = new Map(
    coachRec.recommendations.map((r) => [r.findingId, r.displayTitle])
  );

  // Build a map from findingId → AI reason (for recommended items)
  const reasonById = new Map(
    coachRec.recommendations.map((r) => [r.findingId, r.reason])
  );

  // Track which IDs were originally recommended by AI (before student edits)
  const originallyRecommendedIds = new Set(coachRec.recommendations.map((r) => r.findingId));

  function removeFromOrder(id: string) {
    onSetOrder(orderedIds.filter((x) => x !== id));
  }

  function addToOrder(id: string) {
    onSetOrder([...orderedIds, id]);
  }

  function moveUp(index: number) {
    if (index === 0) return;
    onSetOrder(moveItem(orderedIds, index, index - 1));
  }

  function moveDown(index: number) {
    if (index === orderedIds.length - 1) return;
    onSetOrder(moveItem(orderedIds, index, index + 1));
  }

  // ── Render ──────────────────────────────────────────────────────────────────

  return (
    <div className="space-y-8">
      {/* ── Presentation story ────────────────────────────────────────── */}
      <div className="bg-blue-50 border border-blue-200 rounded-xl px-6 py-5">
        <div className="flex items-start gap-3">
          <span className="text-blue-500 text-xl mt-0.5" aria-hidden="true">
            ★
          </span>
          <div>
            <p className="text-[11px] font-semibold text-blue-500 uppercase tracking-wider mb-1">
              Recommended Story
            </p>
            <p className="text-sm text-blue-900 leading-relaxed font-medium">
              {coachRec.presentationStory}
            </p>
          </div>
        </div>
      </div>

      {/* ── Recommended slides ────────────────────────────────────────── */}
      <section>
        <div className="flex items-center justify-between mb-3">
          <h2 className="text-base font-semibold text-gray-900">
            Recommended for your presentation
            <span className="ml-2 text-sm font-normal text-gray-500">
              ({orderedIds.length} finding{orderedIds.length !== 1 ? "s" : ""})
            </span>
          </h2>
        </div>

        {orderedIds.length === 0 ? (
          <div className="bg-gray-50 border border-dashed border-gray-300 rounded-xl p-6 text-center">
            <p className="text-sm text-gray-500">
              No findings selected. Add findings from the section below.
            </p>
          </div>
        ) : (
          <div className="space-y-2">
            {orderedIds.map((id, index) => {
              const finding = findingById.get(id);
              if (!finding) return null;
              const displayTitle = displayTitleById.get(id) ?? finding.headline;
              const reason = reasonById.get(id) ?? "";
              const isLast = index === orderedIds.length - 1;

              return (
                <div
                  key={id}
                  className="bg-white border border-gray-200 rounded-xl px-4 py-3 flex items-start gap-3"
                >
                  {/* Reorder controls */}
                  <div className="flex flex-col gap-0.5 flex-shrink-0 pt-0.5">
                    <button
                      onClick={() => moveUp(index)}
                      disabled={index === 0}
                      className="w-6 h-6 flex items-center justify-center rounded text-gray-400 hover:text-gray-700 hover:bg-gray-100 disabled:opacity-20 disabled:cursor-not-allowed transition-colors text-xs"
                      aria-label="Move up"
                    >
                      ▲
                    </button>
                    <button
                      onClick={() => moveDown(index)}
                      disabled={isLast}
                      className="w-6 h-6 flex items-center justify-center rounded text-gray-400 hover:text-gray-700 hover:bg-gray-100 disabled:opacity-20 disabled:cursor-not-allowed transition-colors text-xs"
                      aria-label="Move down"
                    >
                      ▼
                    </button>
                  </div>

                  {/* Content */}
                  <div className="flex-1 min-w-0">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <span className="text-green-600 mr-1.5 text-sm" aria-hidden="true">
                          ✓
                        </span>
                        <span className="text-sm font-semibold text-gray-900">
                          {displayTitle}
                        </span>
                      </div>
                      <button
                        onClick={() => removeFromOrder(id)}
                        className="flex-shrink-0 text-xs text-gray-400 hover:text-red-600 transition-colors"
                        aria-label={`Remove "${displayTitle}"`}
                      >
                        ✕ Remove
                      </button>
                    </div>
                    {reason && (
                      <p className="text-sm text-gray-500 italic mt-1 ml-5 leading-snug">
                        {reason}
                      </p>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* ── Other findings ────────────────────────────────────────────── */}
      {otherFindings.length > 0 && (
        <section>
          <h2 className="text-base font-semibold text-gray-900 mb-1">
            Other findings
          </h2>
          <p className="text-sm text-gray-500 mb-3">
            The AI coach did not recommend these for a 6–8 minute presentation. You can add any of them.
          </p>

          <div className="space-y-2">
            {otherFindings.map((finding) => {
              const wasRecommended = originallyRecommendedIds.has(finding.id);
              const skipReason = wasRecommended
                ? "You removed this from the recommendation."
                : skipReasonById.get(finding.id);

              return (
                <div
                  key={finding.id}
                  className="bg-gray-50 border border-gray-200 rounded-xl px-4 py-3 flex items-start gap-3"
                >
                  <div className="flex-1 min-w-0">
                    <div className="flex items-start justify-between gap-2">
                      <span className="text-sm font-medium text-gray-700">
                        {finding.headline}
                      </span>
                      <button
                        onClick={() => addToOrder(finding.id)}
                        className="flex-shrink-0 text-xs font-semibold text-blue-600 hover:text-blue-800 transition-colors"
                        aria-label={`Add "${finding.headline}"`}
                      >
                        + Add
                      </button>
                    </div>
                    {skipReason && (
                      <p className="text-xs text-gray-400 italic mt-1 leading-snug">
                        {skipReason}
                      </p>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* ── Regenerate ───────────────────────────────────────────────── */}
      <div className="flex items-center gap-3 pt-2 border-t border-gray-100">
        <button
          onClick={onRegenerate}
          disabled={generating}
          className="text-sm text-gray-500 hover:text-gray-800 disabled:opacity-50 transition-colors"
        >
          {generating ? "◌ Regenerating…" : "↺ Regenerate recommendation"}
        </button>
        <span className="text-xs text-gray-400">
          The AI coach will re-read all findings and give a fresh recommendation.
        </span>
      </div>

      {/* ── Sticky bottom bar ─────────────────────────────────────────── */}
      <div className="sticky bottom-4 z-10">
        <div className="bg-white border border-gray-200 rounded-xl px-5 py-3 flex items-center justify-between shadow-md gap-4">
          <p className="text-sm text-gray-600">
            {orderedIds.length === 0 ? (
              "Select at least one finding to continue."
            ) : (
              <>
                <span className="font-semibold text-blue-700">{orderedIds.length}</span>{" "}
                finding{orderedIds.length !== 1 ? "s" : ""} ready for your presentation
              </>
            )}
          </p>
          <Link
            href="/builder"
            aria-disabled={orderedIds.length === 0}
            className={`flex-shrink-0 text-sm font-semibold px-4 py-2 rounded-lg transition-colors ${
              orderedIds.length > 0
                ? "bg-blue-600 text-white hover:bg-blue-700"
                : "bg-gray-200 text-gray-400 pointer-events-none"
            }`}
          >
            Continue to Builder →
          </Link>
        </div>
      </div>
    </div>
  );
}
