"use client";

import { useState } from "react";
import type { QuestionAnalysis, ResponseBasis } from "@/lib/engine";
import { numericHistogram, num, TYPE_LABELS } from "@/lib/explorer/findings";
import { BarList, optionColor } from "./charts";
import { useExporting } from "./ExportableChart";

export function TypeBadge({ type }: { type: keyof typeof TYPE_LABELS }) {
  return (
    <span className="inline-block text-[11px] font-medium px-2 py-0.5 rounded-full bg-gray-100 text-gray-600 whitespace-nowrap">
      {TYPE_LABELS[type]}
    </span>
  );
}

export function BasisLine({ basis }: { basis: ResponseBasis }) {
  return (
    <p className="text-xs text-gray-500">
      <span className="font-medium text-gray-700">{basis.valid}</span> of {basis.respondents} respondents answered
      {basis.missing > 0 && <> · {basis.missing} no answer</>}
      {basis.invalid > 0 && <> · {basis.invalid} unusable</>}
    </p>
  );
}

function StatGrid({ items }: { items: [string, string][] }) {
  return (
    <dl className="grid grid-cols-3 sm:grid-cols-5 gap-2">
      {items.map(([k, v]) => (
        <div key={k} className="bg-gray-50 rounded-lg px-2 py-1.5">
          <dt className="text-[11px] text-gray-500">{k}</dt>
          <dd className="text-sm font-semibold text-gray-800 tabular-nums">{v}</dd>
        </div>
      ))}
    </dl>
  );
}

function ResponseList({ responses }: { responses: string[] }) {
  const [all, setAll] = useState(false);
  const exporting = useExporting();
  const shown = all || exporting ? responses : responses.slice(0, 8);
  return (
    <div className="space-y-2">
      <ul className="space-y-1.5">
        {shown.map((r, i) => (
          <li key={i} className="text-sm text-gray-700 bg-gray-50 rounded-lg px-3 py-2 leading-relaxed">
            “{r}”
          </li>
        ))}
      </ul>
      {responses.length > 8 && !exporting && (
        <button type="button" onClick={() => setAll((v) => !v)} className="text-xs font-medium text-blue-600 hover:text-blue-800">
          {all ? "Show fewer" : `Show all ${responses.length} responses`}
        </button>
      )}
    </div>
  );
}

/** Chart + numbers for one question. Works for every question type. */
export default function QuestionResult({ analysis }: { analysis: QuestionAnalysis }) {
  const { basis, stats } = analysis;

  if (basis.valid === 0) {
    return <p className="text-sm text-gray-500">Nobody answered this question.</p>;
  }

  switch (stats.kind) {
    case "categorical": {
      const n = stats.options.length;
      return (
        <div className="space-y-3">
          {stats.ordered ? (
            <div className="space-y-1.5">
              {stats.options.map((o, i) => (
                <BarList key={o.label} rows={[o]} color={optionColor(i, n, true)} denominator={basis.valid} />
              ))}
            </div>
          ) : (
            <BarList rows={stats.options} denominator={basis.valid} />
          )}
          <p className="text-xs text-gray-500">
            Percentages are out of the {basis.valid} respondents who answered.
            {stats.modes.length > 0 && (
              <>
                {" "}Most common: <span className="font-medium text-gray-700">{stats.modes.join(", ")}</span>
                {stats.modes.length > 1 && " (tied)"}.
              </>
            )}
            {stats.median && (
              <>
                {" "}Median:{" "}
                <span className="font-medium text-gray-700">
                  {stats.median.lower === stats.median.upper ? stats.median.lower : `between ${stats.median.lower} and ${stats.median.upper}`}
                </span>
                .
              </>
            )}
          </p>
          {stats.codedSummary && (
            <StatGrid
              items={[
                ["Mean", num(stats.codedSummary.mean)],
                ["Median", num(stats.codedSummary.median)],
                ["Lowest", num(stats.codedSummary.min)],
                ["Highest", num(stats.codedSummary.max)],
                ["n", String(stats.codedSummary.n)],
              ]}
            />
          )}
        </div>
      );
    }
    case "multiple":
      return (
        <div className="space-y-3">
          <BarList rows={stats.options} denominator={basis.valid} />
          <p className="text-xs text-gray-500">
            Each bar shows how many of the {basis.valid} respondents selected that option. People could select more
            than one, so the percentages add up to more than 100%.
            {stats.meanSelectionsPerRespondent !== null && (
              <> On average, each person selected {num(stats.meanSelectionsPerRespondent)} options.</>
            )}
          </p>
        </div>
      );
    case "numeric": {
      const s = stats.summary;
      const bins = numericHistogram(stats.valueCounts);
      const total = bins.reduce((t, b) => t + b.count, 0);
      return (
        <div className="space-y-3">
          {s && (
            <StatGrid
              items={[
                ["Mean", num(s.mean)],
                ["Median", num(s.median)],
                ["Lowest", num(s.min)],
                ["Highest", num(s.max)],
                ["n", String(s.n)],
              ]}
            />
          )}
          <BarList rows={bins.map((b) => ({ ...b, percent: total ? (b.count / total) * 100 : 0 }))} denominator={total} />
          {stats.invalidResponses.length > 0 && (
            <p className="text-xs text-amber-700">
              Not read as numbers: {stats.invalidResponses.map((r) => `“${r}”`).join(", ")}
            </p>
          )}
        </div>
      );
    }
    case "open_ended": {
      const repeated = stats.responseCounts.filter((r) => r.count > 1);
      return (
        <div className="space-y-3">
          <p className="text-xs text-gray-500">
            {stats.responses.length} written responses ({stats.distinct} different).
          </p>
          {repeated.length > 0 && (
            <div className="space-y-1">
              <p className="text-xs font-medium text-gray-600">Answers given by more than one person</p>
              <BarList rows={repeated} denominator={basis.valid} />
            </div>
          )}
          <ResponseList responses={stats.responses} />
        </div>
      );
    }
    case "metadata":
      return (
        <p className="text-sm text-gray-500">
          {stats.distinct} different values{stats.first ? ` (first: ${stats.first}; last: ${stats.last})` : ""}.
        </p>
      );
  }
}
