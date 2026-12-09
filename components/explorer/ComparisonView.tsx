"use client";

import type { GroupComparison } from "@/lib/engine";
import { num, pct } from "@/lib/explorer/findings";
import { GroupedBars, RangePlot, StackedBars } from "./charts";
import { useExporting } from "./ExportableChart";

function SmallGroupNote({
  comparison,
  smallGroups,
}: {
  comparison: GroupComparison;
  smallGroups: string[];
}) {
  if (smallGroups.length === 0) return null;
  return (
    <div className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
      <span className="font-semibold">
        Small group{smallGroups.length > 1 ? "s" : ""}:
      </span>{" "}
      {smallGroups
        .map((l) => {
          const n = comparison.groups.find((g) => g.label === l)?.size ?? 0;
          return `${l} (${n} ${n === 1 ? "person" : "people"})`;
        })
        .join(", ")}
      . With so few people, one or two answers change the percentages a lot —
      describe these results carefully.
    </div>
  );
}

const th =
  "px-2 py-1.5 text-left text-[11px] font-semibold text-gray-500 uppercase tracking-wide whitespace-nowrap";
const td = "px-2 py-1.5 text-sm text-gray-700 tabular-nums whitespace-nowrap";

/** How a comparison is drawn. A display setting only: the survey data is never changed. */
export interface ComparisonDisplay {
  chart: "stacked" | "grouped";
  /** Five-point scales: show three categories (1+2, 3, 4+5). */
  combine: boolean;
}
export const DEFAULT_DISPLAY: ComparisonDisplay = {
  chart: "stacked",
  combine: false,
};

/** True when the compared question is a five-point scale that can be shown as three categories. */
export function canCombine(comparison: GroupComparison): boolean {
  const s = comparison.groups[0]?.analysis.stats;
  return !!s && s.kind === "categorical" && s.ordered && s.options.length === 5;
}

/** Three categories (lower two, middle, upper two), counted from the original answers. */
function combinedOptions(
  labels: string[],
  numeric: boolean,
): { label: string; members: string[] }[] {
  const [a, b, c, d, e] = labels;
  if (numeric) {
    return [
      { label: `Negative (${a}+${b})`, members: [a, b] },
      { label: `Neutral (${c})`, members: [c] },
      { label: `Positive (${d}+${e})`, members: [d, e] },
    ];
  }
  return [
    { label: `${a} + ${b}`, members: [a, b] },
    { label: c, members: [c] },
    { label: `${d} + ${e}`, members: [d, e] },
  ];
}

/** Chart + table for one question compared across the groups of another. */
export default function ComparisonView({
  comparison,
  smallGroups,
  display = DEFAULT_DISPLAY,
  chartOnly = false,
}: {
  comparison: GroupComparison;
  smallGroups: string[];
  display?: ComparisonDisplay;
  /** Slides: the chart without the table and notes. */
  chartOnly?: boolean;
}) {
  const { groups, target } = comparison;
  const exporting = useExporting();
  const first = groups[0]?.analysis.stats;

  const header = (
    <div className="space-y-1">
      <p className="text-xs text-gray-500">
        Groups: {groups.map((g) => `${g.label} (${g.size})`).join(" · ")}
        {comparison.groupMissing > 0 && (
          <>
            {" "}
            · {comparison.groupMissing} not in any group (no answer to “
            {comparison.group.header}”)
          </>
        )}
      </p>
      <SmallGroupNote comparison={comparison} smallGroups={smallGroups} />
    </div>
  );

  if (groups.length === 0 || !first) {
    return (
      <p className="text-sm text-gray-500">
        Nobody answered the grouping question.
      </p>
    );
  }

  if (first.kind === "categorical" || first.kind === "multiple") {
    const combine = display.combine && canCombine(comparison);
    const sets = combine
      ? combinedOptions(
          first.options.map((o) => o.label),
          !!comparison.target.numericCoded,
        )
      : null;
    const options = sets
      ? sets.map((x) => x.label)
      : first.options.map((o) => o.label);
    const rows = groups.map((g) => {
      const s = g.analysis.stats;
      const original =
        s.kind === "categorical" || s.kind === "multiple" ? s.options : [];
      const valid = g.analysis.basis.valid;
      // Combined categories: counts added up from the original answers; % of the group's answers.
      const values = sets
        ? sets.map((set) => {
            const count = original
              .filter((o) => set.members.includes(o.label))
              .reduce((t, o) => t + o.count, 0);
            return {
              label: set.label,
              count,
              percent: valid > 0 ? (count / valid) * 100 : 0,
            };
          })
        : original;
      return { label: g.label, valid, values, analysis: g.analysis };
    });
    const ordered = first.kind === "categorical" && first.ordered;
    const grouped = first.kind === "multiple" || display.chart === "grouped";
    return (
      <div className="space-y-4">
        {header}
        {grouped ? (
          <GroupedBars options={options} groups={rows} />
        ) : (
          <StackedBars groups={rows} options={options} ordered={ordered} />
        )}
        {!chartOnly && (
          <>
            <div className="overflow-x-auto border border-gray-100 rounded-lg">
              <table className="min-w-full">
                <thead className="bg-gray-50">
                  <tr>
                    <th className={th}>Group</th>
                    <th className={th}>Answered</th>
                    {options.map((o) => (
                      <th key={o} className={th} title={o}>
                        {!exporting && o.length > 24 ? `${o.slice(0, 22)}…` : o}
                      </th>
                    ))}
                    {ordered &&
                      !combine &&
                      first.kind === "categorical" &&
                      first.codedSummary !== undefined && (
                        <th className={th}>Mean</th>
                      )}
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r) => {
                    const s = r.analysis.stats;
                    return (
                      <tr key={r.label} className="border-t border-gray-100">
                        <td className={`${td} font-medium`}>{r.label}</td>
                        <td className={td}>
                          {r.valid}
                          {r.analysis.basis.respondents !== r.valid && (
                            <span className="text-gray-400">
                              {" "}
                              / {r.analysis.basis.respondents}
                            </span>
                          )}
                        </td>
                        {options.map((o) => {
                          const v = r.values.find((x) => x.label === o);
                          return (
                            <td key={o} className={td}>
                              {v ? (
                                <>
                                  {v.count}{" "}
                                  <span className="text-gray-400">
                                    ({pct(v.percent)})
                                  </span>
                                </>
                              ) : (
                                "–"
                              )}
                            </td>
                          );
                        })}
                        {ordered &&
                          !combine &&
                          first.kind === "categorical" &&
                          first.codedSummary !== undefined && (
                            <td className={td}>
                              {s.kind === "categorical" && s.codedSummary
                                ? num(s.codedSummary.mean)
                                : "–"}
                            </td>
                          )}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <p className="text-xs text-gray-500">
              Percentages are within each group (out of the people in that group
              who answered).
              {combine &&
                " Categories are combined for this graph only; the survey answers are unchanged."}
              {first.kind === "multiple" &&
                " People could select more than one option, so a group's percentages add up to more than 100%."}
            </p>
          </>
        )}
      </div>
    );
  }

  if (first.kind === "numeric") {
    const stats = groups.map((g) => ({
      g,
      s: g.analysis.stats.kind === "numeric" ? g.analysis.stats.summary : null,
    }));
    return (
      <div className="space-y-4">
        {header}
        <RangePlot
          groups={stats
            .filter((x) => x.s)
            .map(({ g, s }) => ({
              label: g.label,
              n: s!.n,
              min: s!.min,
              max: s!.max,
              mean: s!.mean,
              median: s!.median,
            }))}
        />
        {!chartOnly && (
          <div className="overflow-x-auto border border-gray-100 rounded-lg">
            <table className="min-w-full">
              <thead className="bg-gray-50">
                <tr>
                  {["Group", "n", "Mean", "Median", "Lowest", "Highest"].map(
                    (h) => (
                      <th key={h} className={th}>
                        {h}
                      </th>
                    ),
                  )}
                </tr>
              </thead>
              <tbody>
                {stats.map(({ g, s }) => (
                  <tr key={g.label} className="border-t border-gray-100">
                    <td className={`${td} font-medium`}>{g.label}</td>
                    <td className={td}>{s ? s.n : 0}</td>
                    <td className={td}>{s ? num(s.mean) : "–"}</td>
                    <td className={td}>{s ? num(s.median) : "–"}</td>
                    <td className={td}>{s ? num(s.min) : "–"}</td>
                    <td className={td}>{s ? num(s.max) : "–"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    );
  }

  if (first.kind === "open_ended") {
    return (
      <div className="space-y-4">
        {header}
        {groups.map((g) => {
          const s = g.analysis.stats;
          const responses = s.kind === "open_ended" ? s.responses : [];
          return (
            <div key={g.label} className="space-y-1.5">
              <p className="text-sm font-medium text-gray-700">
                {g.label}{" "}
                <span className="text-gray-400 font-normal">
                  — {responses.length} responses
                </span>
              </p>
              {responses.length === 0 ? (
                <p className="text-xs text-gray-400">No written responses.</p>
              ) : (
                <ul className="space-y-1">
                  {responses.map((r, i) => (
                    <li
                      key={i}
                      className="text-sm text-gray-700 bg-gray-50 rounded-lg px-3 py-1.5"
                    >
                      “{r}”
                    </li>
                  ))}
                </ul>
              )}
            </div>
          );
        })}
      </div>
    );
  }

  return (
    <p className="text-sm text-gray-500">
      “{target.header}” is not a survey question, so there is nothing to
      compare.
    </p>
  );
}
