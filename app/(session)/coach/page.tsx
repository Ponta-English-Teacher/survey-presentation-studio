"use client";

import { useEffect, useState, useCallback } from "react";
import Link from "next/link";
import type { PivotTable } from "@/lib/csv";
import type { PresentationFinding } from "@/lib/findings";
import type { CoachRec } from "@/lib/coach";
import { toObservation } from "@/lib/semantic";
import { useSession } from "@/components/shell/SessionProvider";
import CoachView from "@/components/coach/CoachView";

// ── Payload builder ───────────────────────────────────────────────────────────

interface PivotPayload {
  causeColumn: string;
  resultColumn: string;
  balance: string;
  rowLabels: string[];
  colLabels: string[];
  cells: number[][];
  rowTotals: number[];
  colTotals: number[];
  grand: number;
}

interface FindingPayload {
  id: string;
  type: string;
  headline: string;
  title: string;
  observation: string;
  confidence: string;
  supportingCounts?: Array<{ column: string; counts: Record<string, number> }>;
  pivot?: PivotPayload;
}

function buildFindingPayload(
  f: PresentationFinding,
  categoryCounts: { column: string; counts: Record<string, number> }[],
  totalRespondents: number,
  allPivots: PivotTable[]
): FindingPayload {
  const ref = f.supportingRef;
  const supportingCounts: Array<{ column: string; counts: Record<string, number> }> = [];
  let pivot: PivotPayload | undefined;

  if (ref.kind === "category_counts") {
    const cat = categoryCounts.find((c) => c.column === ref.column);
    if (cat) supportingCounts.push({ column: cat.column, counts: cat.counts });
  } else if (ref.kind === "category_counts_multi") {
    for (const col of ref.columns) {
      const cat = categoryCounts.find((c) => c.column === col);
      if (cat) supportingCounts.push({ column: cat.column, counts: cat.counts });
    }
  } else {
    const pt = allPivots.find((t) => t.colA === ref.colA && t.colB === ref.colB);
    if (pt) {
      pivot = {
        causeColumn: pt.colA,
        resultColumn: pt.colB,
        balance: pt.meta.balance,
        rowLabels: pt.rowLabels,
        colLabels: pt.colLabels,
        cells: pt.cells,
        rowTotals: pt.rowTotals,
        colTotals: pt.colTotals,
        grand: pt.grand,
      };
    }
  }

  return {
    id: f.id,
    type: f.type,
    headline: f.headline,
    title: f.title,
    observation: toObservation(f, categoryCounts, totalRespondents, allPivots),
    confidence: f.confidence,
    supportingCounts: supportingCounts.length > 0 ? supportingCounts : undefined,
    pivot,
  };
}

// ── Page ──────────────────────────────────────────────────────────────────────

export default function CoachPage() {
  const {
    base,
    findings,
    allPivots,
    causeColumns,
    resultColumns,
    coachRec,
    recommendedOrder,
    researchContext,
    setCoachRec,
    setRecommendedOrder,
  } = useSession();

  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Local ordered list — syncs to session on each edit
  const [orderedIds, setOrderedIds] = useState<string[]>(recommendedOrder);

  // Guard: no CSV
  if (!base) {
    return (
      <main className="min-h-screen bg-gray-50 flex items-center justify-center">
        <div className="text-center space-y-3 px-4">
          <p className="text-gray-600 text-sm">
            No survey data found. Please upload a CSV first.
          </p>
          <Link
            href="/"
            className="inline-block text-sm font-medium text-blue-600 hover:text-blue-800"
          >
            ← Back to Upload
          </Link>
        </div>
      </main>
    );
  }

  if (findings.length === 0) {
    return (
      <main className="min-h-screen bg-gray-50 flex items-center justify-center">
        <div className="text-center space-y-3 px-4">
          <p className="text-gray-600 text-sm">
            No findings were discovered. Go back and check your Research Setup.
          </p>
          <Link
            href="/"
            className="inline-block text-sm font-medium text-blue-600 hover:text-blue-800"
          >
            ← Back to Setup
          </Link>
        </div>
      </main>
    );
  }

  const generate = useCallback(async () => {
    if (!base) return;
    setGenerating(true);
    setError(null);
    try {
      const payload = {
        causeColumns,
        resultColumns,
        totalRespondents: base.totalRespondents,
        findings: findings.map((f) =>
          buildFindingPayload(f, base.categoryCounts, base.totalRespondents, allPivots)
        ),
        researchContext,
      };

      const res = await fetch("/api/coach-recommendation", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Unexpected error");

      const rec = data as CoachRec;
      setCoachRec(rec);
      const ids = rec.recommendations.map((r) => r.findingId);
      setOrderedIds(ids);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unknown error");
    } finally {
      setGenerating(false);
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [base, findings, allPivots, causeColumns, resultColumns]);

  // Auto-generate when there is no cached recommendation
  useEffect(() => {
    if (!coachRec) {
      generate();
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function handleSetOrder(ids: string[]) {
    setOrderedIds(ids);
    setRecommendedOrder(ids);
  }

  // ── Render ──────────────────────────────────────────────────────────────────

  return (
    <main className="min-h-screen bg-gray-50">
      <div className="max-w-3xl mx-auto px-4 py-10 space-y-6">
        {/* Page header */}
        <header className="space-y-1">
          <h1 className="text-2xl font-bold text-gray-900">AI Presentation Coach</h1>
          <p className="text-gray-500 text-sm">
            The AI coach reviews all your findings and recommends the strongest
            presentation. You can accept, remove, add, or reorder — the final
            decision is always yours.
          </p>
        </header>

        {/* Loading */}
        {generating && (
          <div className="bg-white border border-gray-200 rounded-xl p-10 flex flex-col items-center gap-4">
            <div className="w-10 h-10 border-4 border-blue-200 border-t-blue-600 rounded-full animate-spin" />
            <div className="text-center space-y-1">
              <p className="text-sm font-medium text-gray-700">
                AI Coach is reviewing your findings…
              </p>
              <p className="text-xs text-gray-400">This usually takes 10–15 seconds.</p>
            </div>
          </div>
        )}

        {/* Error */}
        {error && !generating && (
          <div className="bg-red-50 border border-red-200 rounded-xl p-5 space-y-3">
            <p className="text-sm text-red-700">{error}</p>
            <button
              onClick={generate}
              className="text-sm font-medium text-red-600 hover:text-red-800 transition-colors"
            >
              Try again →
            </button>
          </div>
        )}

        {/* Recommendation UI */}
        {coachRec && !generating && (
          <CoachView
            findings={findings}
            coachRec={coachRec}
            orderedIds={orderedIds}
            onSetOrder={handleSetOrder}
            onRegenerate={generate}
            generating={generating}
          />
        )}
      </div>
    </main>
  );
}
