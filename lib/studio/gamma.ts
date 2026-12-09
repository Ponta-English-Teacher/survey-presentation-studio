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

const DEFAULT: DisplaySetting = { chart: "stacked", combine: false };

export function gammaInstructions(count: number, level: Deck["level"]): string {
  return `Create exactly ${count} presentation slides, in the order given.

IMPORTANT:
- Use the provided slide content without rewriting it (titles, subtitles and bullet points exactly as written).
- Place each narration in the speaker notes of its corresponding slide.
- Do not display narration on the slides.
- Preserve the English language level of the narration${level ? ` (${LEVELS[level]})` : ""}; do not rewrite it.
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
): string[] {
  if (graph.kind === "question") {
    const q = dataset.questions.find((x) => x.header === graph.header);
    if (!q) return [];
    const a = describeQuestion(dataset, q);
    const kind =
      a.stats.kind === "numeric"
        ? "Summary of the numbers (no chart needed if a table is clearer)"
        : "Bar chart of the answers (percent of the people who answered)";
    return [
      `Chart: ${graph.header}`,
      `  Chart type: ${kind}`,
      "  Data (use exactly):",
      ...rows(analysisTable(a)),
    ];
  }
  const c = computeComparison(dataset, graph);
  if (!c) return [];
  const title = `${graph.targetHeader} — by ${graph.groupHeader}`;
  const display = displays[pairKey(graph)] ?? DEFAULT;
  const first = c.groups[0]?.analysis.stats;
  if (!first || (first.kind !== "categorical" && first.kind !== "multiple")) {
    return [
      `Chart: ${title}`,
      "  Chart type: bar chart of each group's average",
      "  Data (use exactly):",
      ...rows(comparisonTable(c)),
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
  const header = [
    "Group",
    "n (answered)",
    ...sets.flatMap((x) => [`${x.label} (count)`, `${x.label} (%)`]),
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
    return `    ${[g.label, String(n), ...cells].join(" | ")}`;
  });
  return [
    `Chart: ${title}`,
    `  Chart type: ${chartType}`,
    combine
      ? `  Answer categories: three combined categories (${sets.map((x) => x.label).join(", ")}), counted from the original five answers`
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

function slideContent(
  dataset: SurveyDataset,
  slide: Slide,
  displays: Record<string, DisplaySetting>,
): string[] {
  const title = slide.title.trim() || "(no title)";
  if (slide.layout === "title") {
    return [
      "Layout: title slide (large title, no chart)",
      `Title: ${title}`,
      ...(slide.subtitle?.trim() ? [`Subtitle: ${slide.subtitle.trim()}`] : []),
      ...(slide.presenter?.trim()
        ? [`Presenter(s): ${slide.presenter.trim()}`]
        : []),
      ...(slide.date?.trim() ? [`Date: ${slide.date.trim()}`] : []),
    ];
  }
  const bullets = visibleBullets(slide);
  return [
    `Title: ${title}`,
    ...(bullets.length
      ? ["Bullet points:", ...bullets.map((b) => `- ${b}`)]
      : []),
    ...(slide.graph ? chartLines(dataset, slide.graph, displays) : []),
  ];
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
  const sections = deck.slides.map((s, i) => {
    const notes = s.narration.trim();
    if (!notes) missingNarration.push(i + 1);
    return [
      `--- SLIDE ${i + 1} ---`,
      "Slide content:",
      ...slideContent(dataset, s, displays),
      "",
      "Speaker notes (narration, not shown on the slide):",
      notes || "(none)",
    ].join("\n");
  });
  return {
    prompt: `${gammaInstructions(deck.slides.length, deck.level)}\n\n${sections.join("\n\n")}\n`,
    missingNarration,
  };
}
