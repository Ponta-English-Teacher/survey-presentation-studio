"use client";

import { useState } from "react";
import type { SlideBlueprint, ChartReadyData, SlideType } from "@/lib/blueprint";

// ── Visual config ─────────────────────────────────────────────────────────────

const SLIDE_CONFIG: Record<
  SlideType,
  { label: string; accent: string; badge: string; badgeText: string }
> = {
  title:            { label: "Title",            accent: "bg-gray-400",   badge: "bg-gray-100",    badgeText: "text-gray-600"   },
  participants:     { label: "Participants",      accent: "bg-teal-400",   badge: "bg-teal-50",     badgeText: "text-teal-800"   },
  category_ranking: { label: "Category Ranking", accent: "bg-amber-400",  badge: "bg-amber-50",    badgeText: "text-amber-800"  },
  finding:          { label: "Finding",          accent: "bg-purple-400", badge: "bg-purple-50",   badgeText: "text-purple-800" },
  relationship:     { label: "Relationship",     accent: "bg-indigo-400", badge: "bg-indigo-50",   badgeText: "text-indigo-800" },
  inconclusive:     { label: "Inconclusive",     accent: "bg-gray-300",   badge: "bg-gray-100",    badgeText: "text-gray-600"   },
  conclusion:       { label: "Conclusion",       accent: "bg-blue-400",   badge: "bg-blue-50",     badgeText: "text-blue-800"   },
  limitations:      { label: "Limitations",      accent: "bg-orange-400", badge: "bg-orange-50",   badgeText: "text-orange-800" },
};

// ── Chart data preview ────────────────────────────────────────────────────────

function pct(n: number, total: number): string {
  if (total === 0) return "—";
  return `${Math.round((n / total) * 100)}%`;
}

function ChartDataPreview({ data }: { data: ChartReadyData }) {
  if (!data) {
    return (
      <p className="text-xs text-gray-400 italic">Text slide — no chart data.</p>
    );
  }

  if (data.kind === "bar") {
    return (
      <div className="space-y-1">
        <p className="text-[11px] font-semibold text-gray-500 mb-1.5">
          {data.displayLabel} (n={data.total})
        </p>
        {Object.entries(data.data).map(([label, count]) => (
          <div key={label} className="flex justify-between text-xs text-gray-700">
            <span>{label}</span>
            <span className="text-gray-500 tabular-nums">
              {count} ({pct(count, data.total)})
            </span>
          </div>
        ))}
      </div>
    );
  }

  if (data.kind === "ranked_bar") {
    return (
      <div className="space-y-3">
        <p className="text-[11px] font-semibold text-gray-500">
          Ranked: {data.rankedHighest} (highest) → {data.rankedLowest} (lowest)
        </p>
        {data.data.map((col, i) => (
          <div key={col.column}>
            <p className="text-[11px] font-semibold text-gray-600 mb-0.5">
              {i + 1}. {col.displayLabel}
            </p>
            {Object.entries(col.counts).map(([label, count]) => (
              <div key={label} className="flex justify-between text-xs text-gray-700 ml-3">
                <span>{label}</span>
                <span className="text-gray-500 tabular-nums">
                  {count} ({pct(count, data.total)})
                </span>
              </div>
            ))}
          </div>
        ))}
      </div>
    );
  }

  if (data.kind === "multi_bar") {
    return (
      <div className="space-y-3">
        {data.data.map((col) => (
          <div key={col.column}>
            <p className="text-[11px] font-semibold text-gray-600 mb-0.5">
              {col.displayLabel}
            </p>
            {Object.entries(col.counts).map(([label, count]) => (
              <div key={label} className="flex justify-between text-xs text-gray-700 ml-3">
                <span>{label}</span>
                <span className="text-gray-500 tabular-nums">
                  {count} ({pct(count, data.total)})
                </span>
              </div>
            ))}
          </div>
        ))}
      </div>
    );
  }

  if (data.kind === "grouped_bar") {
    const warn =
      data.balance === "very_limited"
        ? " — very small groups"
        : data.balance === "uneven"
        ? " — uneven groups"
        : "";
    return (
      <div className="space-y-3">
        <p className="text-[11px] font-semibold text-gray-500">
          {data.causeDisplayLabel} × {data.resultDisplayLabel} (n={data.grand}){warn}
        </p>
        {data.rowLabels.map((row, ri) => (
          <div key={row}>
            <p className="text-[11px] font-semibold text-gray-600 mb-0.5">
              {row} (n={data.rowTotals[ri]})
            </p>
            {data.colLabels.map((col, ci) => {
              const count = data.cells[ri][ci];
              return (
                <div
                  key={col}
                  className="flex justify-between text-xs text-gray-700 ml-3"
                >
                  <span>{col}</span>
                  <span className="text-gray-500 tabular-nums">
                    {count} ({pct(count, data.rowTotals[ri])})
                  </span>
                </div>
              );
            })}
          </div>
        ))}
      </div>
    );
  }

  return null;
}

// ── Component ─────────────────────────────────────────────────────────────────

interface Props {
  slide: SlideBlueprint;
}

export default function SlideCard({ slide }: Props) {
  const [expanded, setExpanded] = useState(false);

  const conf = SLIDE_CONFIG[slide.slideType];
  const isAnalytical = ["category_ranking", "finding", "relationship", "inconclusive"].includes(
    slide.slideType
  );

  return (
    <div className="rounded-xl border border-gray-200 overflow-hidden">
      {/* Accent strip */}
      <div className={`h-1 ${conf.accent}`} />

      {/* Collapsed header */}
      <button
        className="w-full text-left bg-white px-4 py-4"
        onClick={() => setExpanded((v) => !v)}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-3 min-w-0">
            <span className="flex-shrink-0 w-6 h-6 rounded-full bg-gray-100 text-[11px] font-bold text-gray-500 flex items-center justify-center">
              {slide.slideNumber}
            </span>
            <div className="min-w-0">
              <p className="text-[15px] font-semibold text-gray-900 leading-snug">
                {slide.slideTitle}
              </p>
              <p className="text-sm text-gray-500 mt-0.5 leading-snug">
                {slide.slidePurpose}
              </p>
            </div>
          </div>
          <div className="flex-shrink-0 flex items-center gap-2 mt-0.5">
            <span
              className={`text-[10px] px-2 py-0.5 rounded-full font-semibold ${conf.badge} ${conf.badgeText}`}
            >
              {conf.label}
            </span>
            <span className="text-[11px] text-gray-400">
              {expanded ? "▲" : "▼"}
            </span>
          </div>
        </div>
      </button>

      {/* Expanded content */}
      {expanded && (
        <div className="border-t border-gray-100 divide-y divide-gray-100">
          {/* Q → E → A structure for analytical slides */}
          {isAnalytical && (
            <>
              {/* Question */}
              <div className="px-5 py-4 bg-gray-50">
                <p className="text-[10px] font-semibold text-gray-400 uppercase tracking-wider mb-1">
                  Question
                </p>
                <p className="text-sm font-medium text-gray-800">
                  {slide.slideQuestion}
                </p>
              </div>

              {/* Evidence */}
              <div className="px-5 py-4 bg-white">
                <p className="text-[10px] font-semibold text-gray-400 uppercase tracking-wider mb-2">
                  Evidence
                </p>
                <ChartDataPreview data={slide.chartReadyData} />
                <p className="text-[11px] text-gray-400 mt-2">
                  Visual: {slide.recommendedVisual}
                </p>
              </div>

              {/* Answer */}
              <div className="px-5 py-4 bg-indigo-50/40">
                <p className="text-[10px] font-semibold text-indigo-400 uppercase tracking-wider mb-1">
                  Key Message
                </p>
                <p className="text-sm font-semibold text-gray-900">
                  {slide.keyMessage}
                </p>
              </div>
            </>
          )}

          {/* Non-analytical: just show the key message and any chart */}
          {!isAnalytical && (
            <div className="px-5 py-4 bg-white space-y-3">
              {slide.slideQuestion && (
                <div>
                  <p className="text-[10px] font-semibold text-gray-400 uppercase tracking-wider mb-1">
                    Framing question
                  </p>
                  <p className="text-sm text-gray-700">{slide.slideQuestion}</p>
                </div>
              )}
              <div>
                <p className="text-[10px] font-semibold text-gray-400 uppercase tracking-wider mb-1">
                  Key message
                </p>
                <p className="text-sm font-semibold text-gray-900">
                  {slide.keyMessage}
                </p>
              </div>
              {slide.chartReadyData && (
                <div>
                  <p className="text-[10px] font-semibold text-gray-400 uppercase tracking-wider mb-2">
                    Chart data
                  </p>
                  <ChartDataPreview data={slide.chartReadyData} />
                </div>
              )}
            </div>
          )}

          {/* Draft narration */}
          <div className="px-5 py-4 bg-white">
            <div className="flex items-center gap-2 mb-2">
              <p className="text-[10px] font-semibold text-gray-400 uppercase tracking-wider">
                Draft speaker notes
              </p>
              <span className="text-[9px] px-1.5 py-0.5 rounded bg-yellow-100 text-yellow-700 font-semibold uppercase tracking-wider">
                Draft
              </span>
            </div>
            <p className="text-sm text-gray-700 leading-relaxed">
              {slide.provisionalNarration}
            </p>
          </div>

          {/* Design guidance */}
          <div className="px-5 py-4 bg-gray-50">
            <p className="text-[10px] font-semibold text-gray-400 uppercase tracking-wider mb-2">
              Design guidance
            </p>
            <div className="space-y-1">
              <p className="text-xs text-gray-600">
                <span className="font-medium">Layout:</span>{" "}
                {slide.layoutSuggestion}
              </p>
              <p className="text-xs text-gray-600">
                <span className="font-medium">Design:</span>{" "}
                {slide.designInstruction}
              </p>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
