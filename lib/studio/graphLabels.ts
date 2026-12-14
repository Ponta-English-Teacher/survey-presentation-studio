/**
 * Japanese labels for graphs on slides. Only the displayed text changes:
 * answers, groups and counts are still looked up by their English (original)
 * labels, and the survey data is never touched.
 */
import type { SurveyDataset } from "../engine";
import { describeQuestion } from "../engine";
import { computeComparison } from "../advice/comparisons";
import type { Deck, GraphRef } from "./deck";
import type { Reading } from "./furigana";
import { langOf, type LangData } from "./language";

export interface GraphLabels {
  headers: string[];
  categories: string[];
  groups: string[];
}

export function graphLabels(dataset: SurveyDataset, graph: GraphRef): GraphLabels {
  if (graph.kind === "question") {
    const q = dataset.questions.find((x) => x.header === graph.header);
    if (!q) return { headers: [], categories: [], groups: [] };
    const s = describeQuestion(dataset, q).stats;
    return { headers: [q.header], categories: s.kind === "categorical" || s.kind === "multiple" ? s.options.map((o) => o.label) : [], groups: [] };
  }
  const c = computeComparison(dataset, graph);
  if (!c) return { headers: [], categories: [], groups: [] };
  const s = c.groups[0]?.analysis.stats;
  return {
    headers: [graph.groupHeader, graph.targetHeader],
    categories: s && (s.kind === "categorical" || s.kind === "multiple") ? s.options.map((o) => o.label) : [],
    groups: c.groups.map((g) => g.label),
  };
}

/** Labels the app can translate itself (numbers and its own combined names). */
export function fixedLabel(label: string): { ja: string; readings: Reading[] } | null {
  if (!/\p{L}/u.test(label)) return { ja: label, readings: [] };
  let m = label.match(/^Rated (\d+)(?:–(\d+))?$/);
  if (m) return { ja: `評価${m[1]}${m[2] ? `〜${m[2]}` : ""}`, readings: [["評価", "ひょうか"]] };
  m = label.match(/^(Negative|Neutral|Positive) \(([\d+]+)\)$/);
  if (m) {
    const [ja, r] = ({ Negative: ["否定的", "ひていてき"], Neutral: ["中立", "ちゅうりつ"], Positive: ["肯定的", "こうていてき"] } as const)[m[1] as "Negative"];
    return { ja: `${ja}（${m[2]}）`, readings: [[ja, r]] };
  }
  return null;
}

/** Japanese for a label, or null when there is none yet. "A + B" combined categories are joined from their parts. */
export function labelJa(lang: LangData, label: string): string | null {
  const direct = fixedLabel(label)?.ja ?? lang.labels[label];
  if (direct) return direct;
  const parts = label.split(" + ");
  if (parts.length === 2) {
    const [a, b] = parts.map((p) => labelJa(lang, p));
    if (a && b) return `${a} + ${b}`;
  }
  return null;
}

/** The label as shown in the chosen slide language. */
export function showLabel(lang: LangData, label: string): string {
  if (lang.slide === "en") return label;
  const ja = labelJa(lang, label);
  if (!ja) return label;
  return lang.slide === "ja" || ja === label ? ja : `${label} / ${ja}`;
}

export function graphTitles(lang: LangData, graph: GraphRef): { en: string | null; ja: string | null } {
  const t = (h: string) => labelJa(lang, h) ?? h;
  const en = graph.kind === "comparison" ? `${graph.targetHeader} — by ${graph.groupHeader}` : graph.header;
  if (lang.slide === "en") return { en, ja: null };
  const ja = graph.kind === "comparison" ? `${t(graph.targetHeader)}（${t(graph.groupHeader)}別）` : t(graph.header);
  return { en: lang.slide === "both" ? en : null, ja };
}

const allGraphs = (deck: Deck) => deck.slides.flatMap((s) => (s.layout !== "title" && s.graph ? [s.graph] : []));

export function deckLabels(dataset: SurveyDataset, deck: Deck): { all: string[]; groups: string[] } {
  const each = allGraphs(deck).map((g) => graphLabels(dataset, g));
  return {
    all: [...new Set(each.flatMap((l) => [...l.headers, ...l.categories, ...l.groups]))],
    groups: [...new Set(each.flatMap((l) => l.groups))],
  };
}

/**
 * Two different answers (or groups) in one graph must not get the same
 * Japanese, or the graph could not be read. Returns the labels to refuse.
 */
export function ambiguousLabels(dataset: SurveyDataset, deck: Deck, lang: LangData = langOf(deck)): Set<string> {
  const bad = new Set<string>();
  for (const graph of allGraphs(deck)) {
    const { categories, groups } = graphLabels(dataset, graph);
    for (const set of [categories, groups]) {
      const seen = new Map<string, string>();
      for (const label of set) {
        const ja = labelJa(lang, label);
        if (!ja) continue;
        const other = seen.get(ja);
        if (other !== undefined && other !== label) bad.add(label).add(other);
        seen.set(ja, label);
      }
    }
  }
  return bad;
}
