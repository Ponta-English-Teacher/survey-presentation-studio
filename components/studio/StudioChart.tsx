"use client";

/**
 * A slide graph with Japanese or bilingual labels. The numbers come from the
 * same engine results as the English graph; only the displayed names differ.
 * (English slides keep using the Data Explorer's own chart components.)
 */
import type { GroupComparison, QuestionAnalysis } from "@/lib/engine";
import { BarList, GroupedBars, optionColor, RangePlot, StackedBars, WrapLabels } from "@/components/explorer/charts";
import { canCombine, combinedOptions } from "@/lib/explorer/combine";
import { numericHistogram, num } from "@/lib/explorer/findings";
import type { DisplaySetting } from "@/lib/advice/comparisons";
import { labelJa, showLabel } from "@/lib/studio/graphLabels";
import type { LangData } from "@/lib/studio/language";

/** Display names for one set of labels; two that would look the same also get their English. */
export function uniqueNames(lang: LangData, labels: string[]): (label: string) => string {
  const shown = labels.map((l) => showLabel(lang, l));
  const names = new Map(labels.map((l, i) => [l, shown.indexOf(shown[i]) === shown.lastIndexOf(shown[i]) ? shown[i] : `${labelJa(lang, l)} / ${l}`]));
  return (l) => names.get(l) ?? l;
}

const words = (lang: LangData, en: string, ja: string) => (lang.slide === "both" ? `${en} / ${ja}` : ja);

function Stats({ lang, items }: { lang: LangData; items: [string, string, string][] }) {
  return (
    <dl className="flex flex-wrap gap-2">
      {items.map(([en, ja, v]) => (
        <div key={en} className="bg-gray-50 rounded-lg px-2 py-1.5">
          <dt className="text-[11px] text-gray-500">{words(lang, en, ja)}</dt>
          <dd className="text-sm font-semibold text-gray-800 tabular-nums">{v}</dd>
        </div>
      ))}
    </dl>
  );
}

function Comparison({ c, display, lang }: { c: GroupComparison; display: DisplaySetting; lang: LangData }) {
  const first = c.groups[0]?.analysis.stats;
  if (!first) return null;
  const group = uniqueNames(lang, c.groups.map((g) => g.label));
  const small = c.groups.filter((g) => g.size < 5);
  const note = small.length > 0 && (
    <p className="text-xs text-amber-800">
      {words(lang, "Small group", "人数の少ないグループ")}: {small.map((g) => `${group(g.label)} (n=${g.size})`).join(", ")}
    </p>
  );
  if (first.kind === "categorical" || first.kind === "multiple") {
    const sets =
      display.combine && canCombine(c)
        ? combinedOptions(first.options.map((o) => o.label), !!c.target.numericCoded)
        : first.options.map((o) => ({ label: o.label, members: [o.label] }));
    const option = uniqueNames(lang, sets.map((x) => x.label));
    const rows = c.groups.map((g) => {
      const s = g.analysis.stats;
      const original = s.kind === "categorical" || s.kind === "multiple" ? s.options : [];
      const valid = g.analysis.basis.valid;
      const values = sets.map((set) => {
        const count = original.filter((o) => set.members.includes(o.label)).reduce((t, o) => t + o.count, 0);
        return { label: option(set.label), count, percent: valid > 0 ? (count / valid) * 100 : 0 };
      });
      return { label: group(g.label), valid, values };
    });
    const options = sets.map((x) => option(x.label));
    return (
      <div className="space-y-3">
        {note}
        {first.kind === "multiple" || display.chart === "grouped" ? (
          <GroupedBars options={options} groups={rows} />
        ) : (
          <StackedBars groups={rows} options={options} ordered={first.kind === "categorical" && first.ordered} />
        )}
      </div>
    );
  }
  if (first.kind === "numeric") {
    return (
      <div className="space-y-3">
        {note}
        <RangePlot
          note={words(lang, "Line = lowest to highest · ● mean · | median", "線＝最小値〜最大値 ・ ● 平均値 ・ | 中央値")}
          groups={c.groups.flatMap((g) => {
            const s = g.analysis.stats.kind === "numeric" ? g.analysis.stats.summary : null;
            return s ? [{ label: group(g.label), n: s.n, min: s.min, max: s.max, mean: s.mean, median: s.median }] : [];
          })}
        />
      </div>
    );
  }
  return null;
}

function Question({ a, lang }: { a: QuestionAnalysis; lang: LangData }) {
  const { stats, basis } = a;
  const answered = <p className="text-xs text-gray-500">{words(lang, `${basis.valid} of ${basis.respondents} respondents answered`, `回答者 ${basis.valid}人／${basis.respondents}人中`)}</p>;
  if (stats.kind === "categorical" || stats.kind === "multiple") {
    const name = uniqueNames(lang, stats.options.map((o) => o.label));
    const rows = stats.options.map((o) => ({ ...o, label: name(o.label) }));
    return (
      <div className="space-y-2">
        {stats.kind === "categorical" && stats.ordered ? (
          rows.map((r, i) => <BarList key={r.label} rows={[r]} color={optionColor(i, rows.length, true)} denominator={basis.valid} />)
        ) : (
          <BarList rows={rows} denominator={basis.valid} />
        )}
        {answered}
        {stats.kind === "categorical" && stats.codedSummary && (
          <Stats lang={lang} items={[["Mean", "平均値", num(stats.codedSummary.mean)], ["Median", "中央値", num(stats.codedSummary.median)]]} />
        )}
      </div>
    );
  }
  if (stats.kind === "numeric") {
    const bins = numericHistogram(stats.valueCounts);
    const total = bins.reduce((t, b) => t + b.count, 0);
    const s = stats.summary;
    return (
      <div className="space-y-2">
        {s && (
          <Stats lang={lang} items={[["Mean", "平均値", num(s.mean)], ["Median", "中央値", num(s.median)], ["Lowest", "最小値", num(s.min)], ["Highest", "最大値", num(s.max)], ["n", "n", String(s.n)]]} />
        )}
        <BarList rows={bins.map((b) => ({ ...b, percent: total ? (b.count / total) * 100 : 0 }))} denominator={total} />
        {answered}
      </div>
    );
  }
  return answered;
}

export function StudioChart({ lang, ...props }: { lang: LangData } & ({ comparison: GroupComparison; display: DisplaySetting } | { analysis: QuestionAnalysis })) {
  return (
    <WrapLabels.Provider value={true}>
      {"comparison" in props ? <Comparison c={props.comparison} display={props.display} lang={lang} /> : <Question a={props.analysis} lang={lang} />}
    </WrapLabels.Provider>
  );
}
