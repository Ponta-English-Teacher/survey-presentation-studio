"use client";

import { createContext, useContext } from "react";
import { num, pct } from "@/lib/explorer/findings";

/** Slides with Japanese or bilingual labels wrap long labels instead of cutting them off. */
export const WrapLabels = createContext(false);
const useLabelClass = () => (useContext(WrapLabels) ? "break-words" : "truncate");

// Validated categorical order (identity) and a single-hue blue ramp (ordered scales).
export const CATEGORICAL = ["#257de0", "#f47230", "#00b894", "#f2a600", "#ee7fac", "#008a17", "#6a4ce2", "#ec4647"];
const OTHER_GRAY = "#9ca3af";
const BLUE_RAMP = ["#84b9f3", "#6aabf1", "#519ced", "#338ced", "#257de0", "#2370cd", "#1b64be", "#1757ac", "#0f4a96"];

/** Colour for option i of n. Ordered scales go light → dark; other questions use fixed identity colours. */
export function optionColor(i: number, n: number, ordered: boolean): string {
  if (ordered) {
    if (n <= 1) return BLUE_RAMP[4];
    return BLUE_RAMP[Math.round((i / (n - 1)) * (BLUE_RAMP.length - 1))];
  }
  return i < CATEGORICAL.length ? CATEGORICAL[i] : OTHER_GRAY;
}

export interface BarRow {
  label: string;
  count: number;
  /** 0–100 */
  percent: number;
}

/** Horizontal bars on a fixed 0–100% scale, with the count and percentage beside each bar. */
export function BarList({ rows, color = CATEGORICAL[0], denominator }: { rows: BarRow[]; color?: string; denominator?: number }) {
  const labelClass = useLabelClass();
  return (
    <div className="space-y-1.5" role="list">
      {rows.map((r) => (
        <div key={r.label} role="listitem" className="grid grid-cols-[minmax(0,11rem)_1fr_auto] sm:grid-cols-[minmax(0,14rem)_1fr_auto] items-center gap-3 text-sm">
          <span className={`text-gray-700 ${labelClass}`} title={r.label}>
            {r.label}
          </span>
          <div className="h-4 bg-gray-100 rounded" title={`${r.label}: ${r.count}${denominator !== undefined ? ` of ${denominator}` : ""} (${pct(r.percent)})`}>
            <div
              className="h-4 rounded-r"
              style={{ width: `${Math.max(0, Math.min(100, r.percent))}%`, background: color, minWidth: r.count > 0 ? 2 : 0 }}
            />
          </div>
          <span className="text-gray-600 tabular-nums text-right whitespace-nowrap w-[6.5rem]">
            {r.count} <span className="text-gray-400">({pct(r.percent)})</span>
          </span>
        </div>
      ))}
    </div>
  );
}

export function Legend({ items }: { items: { label: string; color: string }[] }) {
  return (
    <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-gray-600">
      {items.map((it) => (
        <span key={it.label} className="inline-flex items-center gap-1.5">
          <span className="w-3 h-3 rounded-sm flex-shrink-0" style={{ background: it.color }} />
          {it.label}
        </span>
      ))}
    </div>
  );
}

/** One 100% bar per group, split by answer. Used to compare single-choice and scale questions. */
export function StackedBars({
  groups,
  options,
  ordered,
}: {
  groups: { label: string; valid: number; values: BarRow[] }[];
  options: string[];
  ordered: boolean;
}) {
  const colorOf = (label: string) => optionColor(options.indexOf(label), options.length, ordered);
  const labelClass = useLabelClass();
  return (
    <div className="space-y-3">
      <Legend items={options.map((o) => ({ label: o, color: colorOf(o) }))} />
      <div className="space-y-2">
        {groups.map((g) => (
          <div key={g.label} className="grid grid-cols-[minmax(0,9rem)_1fr] sm:grid-cols-[minmax(0,12rem)_1fr] items-center gap-3 text-sm">
            <span className={`text-gray-700 ${labelClass}`} title={g.label}>
              {g.label} <span className="text-gray-400 tabular-nums">n={g.valid}</span>
            </span>
            <div className="flex h-6 gap-[2px] bg-gray-100 rounded overflow-hidden">
              {g.values
                .filter((v) => v.count > 0)
                .map((v) => (
                  <div
                    key={v.label}
                    className="h-full flex items-center justify-center text-[11px] text-white font-medium overflow-hidden"
                    style={{ width: `${v.percent}%`, background: colorOf(v.label) }}
                    title={`${g.label} — ${v.label}: ${v.count} of ${g.valid} (${pct(v.percent)})`}
                  >
                    {v.percent >= 12 ? pct(v.percent).replace(".0%", "%") : ""}
                  </div>
                ))}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

/** For each answer option, one bar per group (percent of that group). Used for multiple-selection comparisons. */
export function GroupedBars({
  options,
  groups,
}: {
  options: string[];
  groups: { label: string; valid: number; values: BarRow[] }[];
}) {
  const colors = groups.map((_, i) => optionColor(i, groups.length, false));
  return (
    <div className="space-y-3">
      <Legend items={groups.map((g, i) => ({ label: `${g.label} (n=${g.valid})`, color: colors[i] }))} />
      <div className="space-y-3">
        {options.map((opt) => (
          <div key={opt} className="space-y-1">
            <p className="text-sm text-gray-700">{opt}</p>
            {groups.map((g, i) => {
              const v = g.values.find((x) => x.label === opt) ?? { label: opt, count: 0, percent: 0 };
              return (
                <div key={g.label} className="grid grid-cols-[1fr_auto] items-center gap-3 text-xs">
                  <div className="h-3 bg-gray-100 rounded" title={`${g.label} — ${opt}: ${v.count} of ${g.valid} (${pct(v.percent)})`}>
                    <div className="h-3 rounded-r" style={{ width: `${v.percent}%`, background: colors[i], minWidth: v.count > 0 ? 2 : 0 }} />
                  </div>
                  <span className="text-gray-600 tabular-nums w-24 text-right">
                    {v.count} ({pct(v.percent)})
                  </span>
                </div>
              );
            })}
          </div>
        ))}
      </div>
    </div>
  );
}

/** Min–max range with the mean (dot) and median (tick) per group, on one shared axis. */
export function RangePlot({
  groups,
  note,
}: {
  /** Replaces the English key above the plot. */
  note?: string;
  groups: { label: string; n: number; min: number; max: number; mean: number; median: number }[];
}) {
  const labelClass = useLabelClass();
  if (groups.length === 0) return null;
  const lo = Math.min(...groups.map((g) => g.min));
  const hi = Math.max(...groups.map((g) => g.max));
  const span = hi - lo || 1;
  const x = (v: number) => `${((v - lo) / span) * 100}%`;
  return (
    <div className="space-y-2">
      <p className="text-xs text-gray-500">
        {note ?? (
          <>
            Line = lowest to highest answer · <span className="font-semibold">●</span> mean · <span className="font-semibold">|</span> median
          </>
        )}
      </p>
      {groups.map((g, i) => (
        <div key={g.label} className="grid grid-cols-[minmax(0,9rem)_1fr] sm:grid-cols-[minmax(0,12rem)_1fr] items-center gap-3 text-sm">
          <span className={`text-gray-700 ${labelClass}`} title={g.label}>
            {g.label} <span className="text-gray-400 tabular-nums">n={g.n}</span>
          </span>
          <div
            className="relative h-6"
            title={`${g.label}: min ${num(g.min)}, median ${num(g.median)}, mean ${num(g.mean)}, max ${num(g.max)}`}
          >
            <div className="absolute top-1/2 h-[2px] -translate-y-1/2 bg-gray-300" style={{ left: x(g.min), width: `calc(${x(g.max)} - ${x(g.min)})` }} />
            <div className="absolute top-1 bottom-1 w-[2px] bg-gray-700" style={{ left: x(g.median) }} />
            <div
              className="absolute top-1/2 w-3 h-3 -translate-x-1/2 -translate-y-1/2 rounded-full ring-2 ring-white"
              style={{ left: x(g.mean), background: optionColor(i, groups.length, false) }}
            />
          </div>
        </div>
      ))}
      <div className="grid grid-cols-[minmax(0,9rem)_1fr] sm:grid-cols-[minmax(0,12rem)_1fr] gap-3 text-xs text-gray-400 tabular-nums">
        <span />
        <div className="flex justify-between">
          <span>{num(lo)}</span>
          <span>{num(hi)}</span>
        </div>
      </div>
    </div>
  );
}
