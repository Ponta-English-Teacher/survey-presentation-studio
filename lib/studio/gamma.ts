/**
 * Gamma / Felo prompt from the Presentation Studio deck (no AI request).
 *
 * Follows the Research Start App's Stage 4 prompt: the slide content is given
 * exactly as the students edited it, in their order, and each slide's
 * narration is given separately, to go in the speaker notes of that slide and
 * never on the slide. Charts carry the real survey numbers, drawn the way the
 * students chose (100% stacked or side by side; all answers or three
 * combined categories).
 */
import type { SurveyDataset } from "../engine";
import { describeQuestion } from "../engine";
import {
  analysisTable,
  comparisonTable,
  type Table,
} from "../explorer/exportData";
import { canCombine, combinedOptions } from "../explorer/combine";
import { pct } from "../explorer/findings";
import {
  computeComparison,
  pairKey,
  type DisplaySetting,
} from "../advice/comparisons";
import {
  LEVELS,
  visibleBullets,
  type Deck,
  type GraphRef,
  type Slide,
} from "./deck";
import { parenthetical } from "./furigana";
import { graphTitles, showLabel } from "./graphLabels";
import {
  jaDate,
  jaNarration,
  langOf,
  slideText,
  type LangData,
} from "./language";

const DEFAULT: DisplaySetting = { chart: "stacked", combine: false };

const SLIDE_LINES: Record<LangData["slide"], string[]> = {
  en: [],
  ja: [
    "- The slides are in Japanese. Use the Japanese exactly as given; do not translate it back or rewrite it.",
    "- Write every chart title, axis label, legend and category in the Japanese given, in a font that shows Japanese correctly.",
  ],
  both: [
    "- The slides are bilingual. Show BOTH the English and the Japanese of every title, bullet point and chart label, with the Japanese directly under or beside the English, in a font that shows Japanese correctly.",
    "- Draw each chart only once, with bilingual labels.",
  ],
};

function narrationLines(level: Deck["level"], lang: LangData): string[] {
  const english = `Preserve the English language level of the narration${level ? ` (${LEVELS[level]})` : ""}; do not rewrite it.`;
  if (lang.narration === "en") return [`- ${english}`];
  const japanese = `- Copy the Japanese narration into the speaker notes exactly as written; do not translate or rewrite it.${lang.furigana ? " Keep every reading in parentheses, such as 持っている（もっている）." : ""}`;
  return lang.narration === "ja" ? [japanese] : [`- ${english}`, japanese, "- Keep both narration versions in the speaker notes, each under its label."];
}

export function gammaInstructions(
  count: number,
  level: Deck["level"],
  lang: LangData = langOf({ level } as Deck),
): string {
  return `Create exactly ${count} presentation slides, in the order given.

IMPORTANT:
- Use the provided slide content without rewriting it (titles, subtitles and bullet points exactly as written).
- Place each narration in the speaker notes of its corresponding slide.
- Do not display narration on the slides.
${[...SLIDE_LINES[lang.slide], ...narrationLines(level, lang)].join("\n")}
- Use every number exactly as given. Do not invent, estimate, round or change numbers.
- Do not add new information, slides, opinions or conclusions.
- Draw each chart from the data given, as the chart type stated, and label it with percentages and the number of respondents (n).
- Design: clean, modern and easy to read in a classroom; 16:9; large text; one chart per slide; consistent colours.`;
}

const rows = (t: Table) =>
  t
    .slice(1)
    .filter((r) => r.length > 0)
    .map((r) => `    ${r.join(" | ")}`);

/** Chart lines for one slide: title, chart type, categories and the exact data. */
export function chartLines(
  dataset: SurveyDataset,
  graph: GraphRef,
  displays: Record<string, DisplaySetting>,
  lang?: LangData,
): string[] {
  // Display names only: counts and percentages are computed from the original labels.
  const L = (label: string) => (lang ? showLabel(lang, label) : label);
  const heading = (en: string) => {
    if (!lang || lang.slide === "en") return en;
    const t = graphTitles(lang, graph);
    return [t.en, t.ja].filter(Boolean).join(" / ");
  };
  const table = (t: Table) => (lang && lang.slide !== "en" ? localizeTable(t, lang) : t);
  if (graph.kind === "question") {
    const q = dataset.questions.find((x) => x.header === graph.header);
    if (!q) return [];
    const a = describeQuestion(dataset, q);
    const kind =
      a.stats.kind === "numeric"
        ? "Summary of the numbers (no chart needed if a table is clearer)"
        : "Bar chart of the answers (percent of the people who answered)";
    return [
      `Chart: ${heading(graph.header)}`,
      `  Chart type: ${kind}`,
      "  Data (use exactly):",
      ...rows(table(analysisTable(a))),
    ];
  }
  const c = computeComparison(dataset, graph);
  if (!c) return [];
  const title = `${graph.targetHeader} — by ${graph.groupHeader}`;
  const display = displays[pairKey(graph)] ?? DEFAULT;
  const first = c.groups[0]?.analysis.stats;
  if (!first || (first.kind !== "categorical" && first.kind !== "multiple")) {
    return [
      `Chart: ${heading(title)}`,
      "  Chart type: bar chart of each group's average",
      "  Data (use exactly):",
      ...rows(table(comparisonTable(c))),
    ];
  }
  const multiple = first.kind === "multiple";
  const grouped = multiple || display.chart === "grouped";
  const chartType = grouped
    ? "Grouped (side-by-side) bar chart: for each answer category, one bar per group, showing the percentage within each group"
    : "100% stacked horizontal bar chart: one bar per group, divided into the answer categories (percentages within each group)";
  const combine = display.combine && canCombine(c);
  const sets = combine
    ? combinedOptions(
        first.options.map((o) => o.label),
        !!c.target.numericCoded,
      )
    : first.options.map((o) => ({ label: o.label, members: [o.label] }));
  const ja = lang && lang.slide !== "en";
  const header = [
    ja ? L_FIXED(lang, "Group") : "Group",
    ja ? L_FIXED(lang, "n (answered)") : "n (answered)",
    ...sets.flatMap((x) =>
      ja
        ? [`${L(x.label)}（人数）`, `${L(x.label)} (%)`]
        : [`${x.label} (count)`, `${x.label} (%)`],
    ),
  ];
  const lines = c.groups.map((g) => {
    const s = g.analysis.stats;
    const opts =
      s.kind === "categorical" || s.kind === "multiple" ? s.options : [];
    const n = g.analysis.basis.valid;
    const cells = sets.flatMap((x) => {
      const k = opts
        .filter((o) => x.members.includes(o.label))
        .reduce((t, o) => t + o.count, 0);
      return [String(k), pct(n > 0 ? (k / n) * 100 : 0)];
    });
    return `    ${[L(g.label), String(n), ...cells].join(" | ")}`;
  });
  return [
    `Chart: ${heading(title)}`,
    `  Chart type: ${chartType}`,
    combine
      ? `  Answer categories: three combined categories (${sets.map((x) => L(x.label)).join(", ")}), counted from the original five answers`
      : `  Answer categories: ${sets.length} original answers`,
    ...(multiple
      ? [
          "  Note: people could choose more than one answer, so a group's percentages can add up to more than 100%.",
        ]
      : []),
    "  Data (use exactly):",
    `    ${header.join(" | ")}`,
    ...lines,
  ];
}

const FIXED_JA: Record<string, string> = {
  Group: "グループ",
  "n (answered)": "回答者数",
  Answer: "回答",
  Option: "選択肢",
  Count: "人数",
  "Selected by": "選んだ人数",
  "Group size": "グループの人数",
  Answered: "回答者数",
  Respondents: "調査対象者数",
  "No answer": "無回答",
  "Unusable answer": "無効回答",
  Mean: "平均値",
  Median: "中央値",
  Lowest: "最小値",
  Highest: "最大値",
  Statistic: "統計量",
  Value: "値",
  Note: "注",
  "Not in any group": "どのグループにも含まれない",
  "Small group": "人数の少ないグループ",
};

const L_FIXED = (lang: LangData, term: string) =>
  lang.slide === "both" ? `${term} / ${FIXED_JA[term]}` : FIXED_JA[term];

/** Japanese names for the labels of a data table (its first column and header rows); numbers are untouched. */
function localizeTable(t: Table, lang: LangData): Table {
  const cell = (c: string) => {
    if (Object.hasOwn(FIXED_JA, c)) return L_FIXED(lang, c);
    const percent = c.match(/^Percent of answered \(n = (\d+)\)$/);
    if (percent) return `割合（回答者 n = ${percent[1]}）`;
    const column = c.match(/^(.*) \((count|%)\)$/);
    if (column) return `${showLabel(lang, column[1])}${column[2] === "count" ? "（人数）" : " (%)"}`;
    return showLabel(lang, c);
  };
  return t.map((row) => {
    const header = ["Answer", "Option", "Group", "Statistic", "Value"].includes(row[0]);
    return row.map((c, i) => (header || i === 0 ? cell(c) : NOTE_JA(c)));
  });
}

/** The app's own notes under a table. Other cells (numbers) pass through unchanged. */
function NOTE_JA(c: string): string {
  if (c.startsWith("Percentages are within each group")) return "割合は各グループ内（そのグループで回答した人数）に対するものです。";
  if (c.startsWith("People could select more than one option, so a group")) return "複数回答のため、各グループの割合の合計は100%を超えます。";
  if (c.startsWith("People could select more than one option")) return "複数回答のため、割合の合計は100%を超えます。";
  const none = c.match(/^(\d+) of (\d+) respondents did not answer "(.*)"\.$/);
  return none ? `${none[2]}人中${none[1]}人が「${none[3]}」に回答していません。` : c;
}

/** "Title: …" lines for one piece of slide text in the chosen language. */
function textLines(lang: LangData, name: string, en: string): string[] {
  const t = slideText(lang, en);
  if (t.en && t.ja) return [`${name}: ${t.en}`, `${name} (Japanese): ${t.ja}`];
  return [`${name}: ${t.ja ?? t.en}`];
}

function slideContent(
  dataset: SurveyDataset,
  slide: Slide,
  displays: Record<string, DisplaySetting>,
  lang: LangData,
): string[] {
  const title = slide.title.trim() || "(no title)";
  if (slide.layout === "title") {
    return [
      "Layout: title slide (large title, no chart)",
      ...textLines(lang, "Title", title),
      ...(slide.subtitle?.trim()
        ? textLines(lang, "Subtitle", slide.subtitle.trim())
        : []),
      ...(slide.presenter?.trim()
        ? [`Presenter(s): ${slide.presenter.trim()}`]
        : []),
      ...(slide.date?.trim()
        ? [
            `Date: ${lang.slide === "ja" ? jaDate(slide.date.trim()) : lang.slide === "both" && jaDate(slide.date.trim()) !== slide.date.trim() ? `${slide.date.trim()} / ${jaDate(slide.date.trim())}` : slide.date.trim()}`,
          ]
        : []),
    ];
  }
  const bullets = visibleBullets(slide);
  return [
    ...textLines(lang, "Title", title),
    ...(bullets.length
      ? [
          "Bullet points:",
          ...bullets.map((b) => {
            const t = slideText(lang, b);
            return t.en && t.ja ? `- ${t.en}\n  ${t.ja}` : `- ${t.ja ?? t.en}`;
          }),
        ]
      : []),
    ...(slide.graph ? chartLines(dataset, slide.graph, displays, lang) : []),
  ];
}

/** The speaker notes of one slide in the chosen narration language ("" when there is none). */
function speakerNotes(lang: LangData, slide: Slide): string {
  const english = slide.narration.trim();
  if (lang.narration === "en") return english;
  const entry = jaNarration(lang, slide).entry;
  const japanese = !entry
    ? ""
    : lang.furigana
      ? parenthetical(entry.text, entry.readings)
      : entry.text;
  if (lang.narration === "ja") return japanese;
  return [
    english && `English:\n${english}`,
    japanese && `日本語 (Japanese):\n${japanese}`,
  ]
    .filter(Boolean)
    .join("\n\n");
}

export interface DeckPrompt {
  prompt: string;
  /** Slide numbers (1-based) that have no narration yet. */
  missingNarration: number[];
}

export function deckGammaPrompt(
  dataset: SurveyDataset,
  deck: Deck,
  displays: Record<string, DisplaySetting>,
): DeckPrompt {
  const missingNarration: number[] = [];
  const lang = langOf(deck);
  const sections = deck.slides.map((s, i) => {
    const notes = speakerNotes(lang, s);
    if (!notes) missingNarration.push(i + 1);
    return [
      `--- SLIDE ${i + 1} ---`,
      "Slide content:",
      ...slideContent(dataset, s, displays, lang),
      "",
      "Speaker notes (narration, not shown on the slide):",
      notes || "(none)",
    ].join("\n");
  });
  return {
    prompt: `${gammaInstructions(deck.slides.length, deck.level, lang)}\n\n${sections.join("\n\n")}\n`,
    missingNarration,
  };
}
