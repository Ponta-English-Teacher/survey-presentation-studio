"use client";

import { useState } from "react";
import type { PresentationFinding, FindingType } from "@/lib/findings";
import type { BaseAnalysis, PivotTable } from "@/lib/csv";
import type { ResearchContext } from "@/lib/research-context";
import { toObservation, toObservationHeadline } from "@/lib/semantic";
import CategoryCountsView from "@/components/CategoryCountsView";
import PivotTableView from "@/components/PivotTableView";

// ── Visual config ─────────────────────────────────────────────────────────────

const TYPE_CONFIG: Record<
  FindingType,
  { label: string; accent: string; badge: string; badgeText: string }
> = {
  cross_category_ranking: {
    label: "Category Ranking",
    accent: "bg-amber-400",
    badge: "bg-amber-50",
    badgeText: "text-amber-800",
  },
  overall_pattern: {
    label: "Overall Pattern",
    accent: "bg-teal-400",
    badge: "bg-teal-50",
    badgeText: "text-teal-800",
  },
  comparison: {
    label: "Comparison",
    accent: "bg-purple-400",
    badge: "bg-purple-50",
    badgeText: "text-purple-800",
  },
  relationship: {
    label: "Relationship",
    accent: "bg-indigo-400",
    badge: "bg-indigo-50",
    badgeText: "text-indigo-800",
  },
  inconclusive: {
    label: "Inconclusive",
    accent: "bg-gray-300",
    badge: "bg-gray-100",
    badgeText: "text-gray-600",
  },
};

const CONFIDENCE_CONFIG: Record<
  "high" | "medium" | "low",
  { label: string; cls: string }
> = {
  high: { label: "High confidence", cls: "bg-green-100 text-green-800" },
  medium: { label: "Medium confidence", cls: "bg-yellow-100 text-yellow-800" },
  low: { label: "Preliminary", cls: "bg-gray-100 text-gray-600" },
};

// ── Slide pitch sentence (derived from finding type/confidence) ────────────────

function getSlidePitch(f: PresentationFinding): string {
  if (f.type === "cross_category_ranking") {
    return "Compares categories side by side — a strong opening slide that orients the audience before the main analysis.";
  }
  if (f.type === "overall_pattern") {
    if (f.id.startsWith("overall_combined_")) {
      return "A pattern repeated across multiple categories — powerful as a summary slide.";
    }
    if (f.confidence === "high") {
      return "Strong consensus in the data — clear and easy for any audience to follow.";
    }
    return "A clear majority tendency — easy to visualize as a bar chart.";
  }
  if (f.type === "comparison") {
    return "A striking contrast between responses — visual and memorable.";
  }
  if (f.type === "relationship") {
    return "Compares two groups — may generate good classroom discussion.";
  }
  return "Presenting a null result is honest research — and worth discussing.";
}

// ── AI types ──────────────────────────────────────────────────────────────────

interface AIInterpretation {
  summary: string;
  possibleInterpretations: string[];
  presentationAdvice: string;
  speakerNote: string;
}

// ── Props ─────────────────────────────────────────────────────────────────────

interface Props {
  finding: PresentationFinding;
  base: BaseAnalysis;
  pivotTables: PivotTable[];
  selected: boolean;
  onToggleSelect: () => void;
  researchContext: ResearchContext;
}

// ── Component ─────────────────────────────────────────────────────────────────

export default function FindingHeadlineCard({
  finding,
  base,
  pivotTables,
  selected,
  onToggleSelect,
  researchContext,
}: Props) {
  const [expanded, setExpanded] = useState(false);
  const [aiLoading, setAiLoading] = useState(false);
  const [aiResult, setAiResult] = useState<AIInterpretation | null>(null);
  const [aiError, setAiError] = useState<string | null>(null);

  const typeConf = TYPE_CONFIG[finding.type];
  const confConf = CONFIDENCE_CONFIG[finding.confidence];
  const slidePitch = getSlidePitch(finding);

  // Semantic observation: what people DO/ARE/HAVE — not what they "chose"
  const observation = toObservation(finding, base.categoryCounts, base.totalRespondents, pivotTables);
  const semanticHeadline = toObservationHeadline(finding, base.categoryCounts, base.totalRespondents, pivotTables);

  // ── Supporting data ─────────────────────────────────────────────────────────

  function buildSupportingContent(): React.ReactNode {
    const ref = finding.supportingRef;

    if (ref.kind === "category_counts") {
      const cat = base.categoryCounts.find((c) => c.column === ref.column);
      if (!cat) return null;
      return (
        <CategoryCountsView
          column={cat.column}
          counts={cat.counts}
          total={base.totalRespondents}
        />
      );
    }

    if (ref.kind === "category_counts_multi") {
      const cats = ref.columns.flatMap((col) => {
        const c = base.categoryCounts.find((x) => x.column === col);
        return c ? [c] : [];
      });
      return (
        <div className="space-y-4">
          {cats.map((cat) => (
            <CategoryCountsView
              key={cat.column}
              column={cat.column}
              counts={cat.counts}
              total={base.totalRespondents}
            />
          ))}
        </div>
      );
    }

    const pivot = pivotTables.find(
      (t) => t.colA === ref.colA && t.colB === ref.colB
    );
    if (!pivot) return null;
    return <PivotTableView table={pivot} />;
  }

  // ── AI interpretation ───────────────────────────────────────────────────────

  function buildInterpretRequest() {
    const ref = finding.supportingRef;
    const questions: Array<{ column: string; counts: Record<string, number> }> =
      [];
    let pivot:
      | {
          causeColumn: string;
          resultColumn: string;
          rowLabels: string[];
          colLabels: string[];
          cells: number[][];
          rowTotals: number[];
          colTotals: number[];
          grand: number;
        }
      | undefined;

    if (ref.kind === "category_counts") {
      const cat = base.categoryCounts.find((c) => c.column === ref.column);
      if (cat) questions.push({ column: cat.column, counts: cat.counts });
    } else if (ref.kind === "category_counts_multi") {
      for (const col of ref.columns) {
        const cat = base.categoryCounts.find((c) => c.column === col);
        if (cat) questions.push({ column: cat.column, counts: cat.counts });
      }
    } else {
      const pt = pivotTables.find(
        (t) => t.colA === ref.colA && t.colB === ref.colB
      );
      if (pt) {
        pivot = {
          causeColumn: pt.colA,
          resultColumn: pt.colB,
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
      finding: {
        type: finding.type,
        title: finding.title,
        observation,
        confidence: finding.confidence,
        suggestedChart: finding.suggestedChart,
        suggestedDiscussion: finding.suggestedDiscussion,
      },
      totalRespondents: base.totalRespondents,
      questions,
      pivot,
      researchContext,
    };
  }

  async function generateInterpretation() {
    setAiLoading(true);
    setAiError(null);
    try {
      const res = await fetch("/api/interpret-finding", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(buildInterpretRequest()),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Unexpected error");
      setAiResult(data as AIInterpretation);
    } catch (err) {
      setAiError(err instanceof Error ? err.message : "Unknown error");
    } finally {
      setAiLoading(false);
    }
  }

  // ── Render ─────────────────────────────────────────────────────────────────

  return (
    <div
      className={`rounded-xl border overflow-hidden transition-colors ${
        selected
          ? "border-blue-400 shadow-sm shadow-blue-100"
          : "border-gray-200"
      }`}
    >
      {/* Type accent strip */}
      <div
        className={`h-1 ${typeConf.accent} ${selected ? "opacity-100" : "opacity-50"}`}
      />

      {/* ── Collapsed header (always visible) ─────────────────────────── */}
      <div className={selected ? "bg-blue-50/20" : "bg-white"}>
        <div className="flex items-stretch">
          {/* Checkbox column — click does NOT expand card */}
          <label
            className="flex flex-col items-center justify-center gap-1 px-4 py-4 border-r border-gray-100 cursor-pointer select-none flex-shrink-0"
            onClick={(e) => e.stopPropagation()}
          >
            <input
              type="checkbox"
              checked={selected}
              onChange={onToggleSelect}
              className="w-4 h-4 rounded border-gray-300 accent-blue-600 cursor-pointer"
            />
            <span className="text-[8px] font-semibold text-gray-400 uppercase tracking-wider text-center leading-tight whitespace-nowrap">
              Add to
              <br />
              Slides
            </span>
          </label>

          {/* Main content — click to expand */}
          <button
            className="flex-1 text-left px-4 py-4 min-w-0"
            onClick={() => setExpanded((v) => !v)}
          >
            {/* Headline */}
            <p className="text-[15px] font-semibold text-gray-900 leading-snug mb-1.5">
              {semanticHeadline}
            </p>

            {/* Slide pitch */}
            <p className="text-sm text-gray-500 italic leading-snug mb-3">
              {slidePitch}
            </p>

            {/* Badges + expand cue */}
            <div className="flex items-center justify-between gap-2">
              <div className="flex gap-1.5 flex-wrap">
                <span
                  className={`text-[10px] px-2 py-0.5 rounded-full font-semibold ${typeConf.badge} ${typeConf.badgeText}`}
                >
                  {typeConf.label}
                </span>
                <span
                  className={`text-[10px] px-2 py-0.5 rounded-full font-medium ${confConf.cls}`}
                >
                  {confConf.label}
                </span>
              </div>
              <span className="text-[11px] text-gray-400 flex-shrink-0">
                {expanded ? "▲ hide" : "▼ see data"}
              </span>
            </div>
          </button>
        </div>
      </div>

      {/* ── Expanded content ──────────────────────────────────────────── */}
      {expanded && (
        <div className="border-t border-gray-100 divide-y divide-gray-100">
          {/* 1. Supporting data FIRST — the visual before any text */}
          <div className="px-5 py-5 bg-gray-50">
            {buildSupportingContent() ?? (
              <p className="text-sm text-gray-400">
                No supporting data available.
              </p>
            )}
          </div>

          {/* 2. Observational description */}
          <div className="px-5 py-4 bg-white">
            <p className="text-[11px] font-semibold text-gray-400 uppercase tracking-wider mb-2">
              What this shows
            </p>
            <p className="text-sm text-gray-700 leading-relaxed">
              {observation}
            </p>
          </div>

          {/* 3. AI Interpretation — optional, on-demand */}
          <div className="px-5 py-4 bg-white">
            <div className="flex items-center gap-3 mb-3">
              <p className="text-[11px] font-semibold text-gray-400 uppercase tracking-wider">
                AI Interpretation
              </p>
              <button
                onClick={generateInterpretation}
                disabled={aiLoading}
                className={`text-xs font-medium flex items-center gap-1 transition-colors disabled:opacity-50 ${
                  aiResult
                    ? "text-violet-500 hover:text-violet-700"
                    : "text-violet-600 hover:text-violet-800"
                }`}
              >
                <span aria-hidden="true">{aiLoading ? "◌" : "✦"}</span>
                {aiLoading
                  ? "Generating…"
                  : aiResult
                  ? "Regenerate"
                  : "Generate"}
              </button>
            </div>

            {aiError && (
              <p className="text-sm text-red-600">{aiError}</p>
            )}

            {aiResult && (
              <div className="space-y-3">
                <p className="text-sm text-gray-800 leading-relaxed">
                  {aiResult.summary}
                </p>

                {aiResult.possibleInterpretations.length > 0 && (
                  <ul className="space-y-1.5">
                    {aiResult.possibleInterpretations.map((item, i) => (
                      <li
                        key={i}
                        className="flex gap-2 text-sm text-gray-700 leading-relaxed"
                      >
                        <span className="text-violet-400 flex-shrink-0 mt-0.5">
                          •
                        </span>
                        <span>{item}</span>
                      </li>
                    ))}
                  </ul>
                )}

                <div className="grid gap-2 sm:grid-cols-2">
                  <div className="bg-violet-50/60 rounded-lg px-3 py-2.5 border border-violet-100">
                    <p className="text-[10px] font-semibold text-violet-500 uppercase tracking-wider mb-1">
                      Presentation advice
                    </p>
                    <p className="text-sm text-gray-700 leading-relaxed">
                      {aiResult.presentationAdvice}
                    </p>
                  </div>
                  <div className="bg-violet-50/60 rounded-lg px-3 py-2.5 border border-violet-100">
                    <p className="text-[10px] font-semibold text-violet-500 uppercase tracking-wider mb-1">
                      Speaker note
                    </p>
                    <p className="text-sm text-gray-700 leading-relaxed">
                      {aiResult.speakerNote}
                    </p>
                  </div>
                </div>
              </div>
            )}

            {!aiResult && !aiError && !aiLoading && (
              <p className="text-sm text-gray-400 italic">
                Generate an AI interpretation for deeper insight into this finding.
              </p>
            )}
          </div>

          {/* 4. Speaker guidance */}
          <div className="px-5 py-4 bg-gray-50">
            <p className="text-[11px] font-semibold text-gray-400 uppercase tracking-wider mb-2">
              Presentation guidance
            </p>
            <p className="text-sm text-gray-700 leading-relaxed">
              {finding.suggestedDiscussion}
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
