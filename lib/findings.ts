import type { BaseAnalysis, PivotTable } from "./csv";
import { getDisplayLabel } from "./display";

// ── Public types ──────────────────────────────────────────────────────────────

/**
 * overall_pattern  — what the survey shows on the whole (dominant responses,
 *                    or a consistent pattern across multiple questions)
 * comparison       — a notable contrast between response categories
 * relationship     — a possible tendency between a cause and a result variable
 * inconclusive     — a looked-for pattern that the data did not support
 */
export type FindingType =
  | "overall_pattern"
  | "comparison"
  | "relationship"
  | "inconclusive"
  | "cross_category_ranking";

export type ChartType = "bar" | "pie" | "grouped_bar" | "table";

export interface SuggestedChart {
  type: ChartType;
  description: string;
}

export type SupportingRef =
  | { kind: "category_counts"; column: string }
  | { kind: "category_counts_multi"; columns: string[] }
  | { kind: "pivot"; colA: string; colB: string };

export interface PresentationFinding {
  id: string;
  type: FindingType;
  /** Plain-English, student-facing summary (e.g. "Most students spent under ¥5,000 on expenses"). */
  headline: string;
  title: string;
  whyInteresting: string;
  suggestedChart: SuggestedChart;
  suggestedDiscussion: string;
  confidence: "high" | "medium" | "low";
  supportingRef: SupportingRef;
  /** Internal ranking score (0–100). Not displayed to students. */
  score: number;
}

// ── Internal helpers ──────────────────────────────────────────────────────────

function pct(n: number, total: number): string {
  return `${Math.round((n / total) * 100)}%`;
}

/**
 * Average of the max-minus-min column-percentage difference across all
 * result columns in a pivot table.
 * Range 0–100; higher = more distinct row distributions = stronger pattern.
 */
function pivotPatternStrength(table: PivotTable): number {
  const { rowLabels, colLabels, cells, rowTotals } = table;
  if (rowLabels.length < 2 || colLabels.length < 2) return 0;

  let totalDiff = 0;
  let count = 0;
  for (let ci = 0; ci < colLabels.length; ci++) {
    const rowPcts = rowLabels.map((_, ri) =>
      rowTotals[ri] > 0 ? cells[ri][ci] / rowTotals[ri] : 0
    );
    totalDiff += Math.max(...rowPcts) - Math.min(...rowPcts);
    count++;
  }
  return count > 0 ? (totalDiff / count) * 100 : 0;
}

// ── Detector: Overall Pattern ─────────────────────────────────────────────────

/**
 * Surfaces clear patterns in the distribution of RESULT variables only.
 * Participant-profile columns (causeColumns) are excluded on purpose — the
 * fact that 90 % of respondents are female belongs in the Participants slide,
 * not in a Presentation Finding.
 *
 * Combination rule: if three or more result columns share the same dominant
 * response label, they are merged into a single "consistent pattern" finding
 * rather than flooding the list with near-identical cards.
 */
function overallPatternFindings(
  base: BaseAnalysis,
  causeColumns: string[],
  resultCols: string[]
): PresentationFinding[] {
  const total = base.totalRespondents;

  // Collect result columns that have one clearly dominant response (≥ 50 %).
  const dominant = base.categoryCounts
    .filter(({ column }) => resultCols.includes(column))
    .flatMap(({ column, counts }) => {
      const entries = Object.entries(counts);
      if (entries.length < 2) return [];
      const [topLabel, topCount] = entries[0];
      const ratio = topCount / total;
      if (ratio < 0.5) return [];
      return [{ column, topLabel, topCount, ratio }];
    });

  // Group by shared dominant label so we can combine repetitive findings.
  const byLabel = new Map<string, typeof dominant>();
  for (const d of dominant) {
    if (!byLabel.has(d.topLabel)) byLabel.set(d.topLabel, []);
    byLabel.get(d.topLabel)!.push(d);
  }

  const findings: PresentationFinding[] = [];

  for (const [label, group] of byLabel) {
    if (group.length >= 3) {
      // ── Combined finding (three or more columns share the same pattern) ──
      const cols = group.map((g) => g.column);
      const avgRatio = group.reduce((s, g) => s + g.ratio, 0) / group.length;

      findings.push({
        id: `overall_combined_${label.replace(/\W+/g, "_")}`,
        type: "overall_pattern",
        headline: `Students tended to choose "${label}" across ${cols.length} different categories`,
        title: `Students consistently responded "${label}" across multiple categories`,
        whyInteresting: `"${label}" was the most common response in ${group.length} different areas: ${cols.map(getDisplayLabel).join(", ")}. This consistent pattern may indicate a shared tendency among participants.`,
        suggestedChart: {
          type: "bar",
          description: `A set of bar charts — one per category — showing the consistent "${label}" majority`,
        },
        suggestedDiscussion: `This broad pattern could be the central theme of your presentation. Consider why so many different areas produced the same response. What does this reveal about the participants' shared situation or priorities?`,
        confidence: "medium",
        supportingRef: { kind: "category_counts_multi", columns: cols },
        score: 75 + avgRatio * 10,
      });
    } else {
      // ── Individual findings ──
      for (const d of group) {
        const isNearUnanimous = d.ratio >= 0.7;
        findings.push({
          id: `overall_single_${d.column}`,
          type: "overall_pattern",
          headline: isNearUnanimous
            ? `Almost all students chose "${d.topLabel}" for "${getDisplayLabel(d.column)}"`
            : `Most students chose "${d.topLabel}" for "${getDisplayLabel(d.column)}"`,
          title: isNearUnanimous
            ? `Nearly all respondents chose "${d.topLabel}" for ${getDisplayLabel(d.column)}`
            : `"${d.topLabel}" was the most common response for ${getDisplayLabel(d.column)}`,
          whyInteresting: `${d.topCount} out of ${total} respondents (${pct(d.topCount, total)}) chose "${d.topLabel}".${
            isNearUnanimous
              ? " This level of agreement across such a small group is itself a notable finding."
              : ""
          }`,
          suggestedChart: {
            type: "bar",
            description: `Bar chart of all response categories for "${getDisplayLabel(d.column)}"`,
          },
          suggestedDiscussion: isNearUnanimous
            ? `Consider why there is such strong agreement on "${d.topLabel}". What might this reveal about the participants' shared experience or constraints?`
            : `Discuss why "${d.topLabel}" was the most popular choice. Does this match expectations for this group? What might explain this tendency?`,
          confidence: d.ratio >= 0.7 ? "high" : d.ratio >= 0.55 ? "medium" : "low",
          supportingRef: { kind: "category_counts", column: d.column },
          score: isNearUnanimous ? 82 : d.ratio * 76,
        });
      }
    }
  }

  return findings;
}

// ── Detector: Comparison ──────────────────────────────────────────────────────

/**
 * Flags a notable gap between the most and least chosen response within one
 * result variable.  Only result variables are considered; participant-profile
 * columns (causeColumns) are skipped.
 */
function comparisonFindings(
  base: BaseAnalysis,
  causeColumns: string[],
  resultCols: string[]
): PresentationFinding[] {
  const total = base.totalRespondents;
  const findings: PresentationFinding[] = [];

  for (const { column, counts } of base.categoryCounts) {
    if (!resultCols.includes(column)) continue;

    const entries = Object.entries(counts);
    if (entries.length < 3) continue;

    const [topLabel, topCount] = entries[0];
    const [bottomLabel, bottomCount] = entries[entries.length - 1];
    if (bottomCount === 0) continue;

    const ratio = topCount / bottomCount;
    if (ratio < 2.5) continue;

    findings.push({
      id: `comp_gap_${column}`,
      type: "comparison",
      headline: `Far more students chose "${topLabel}" than "${bottomLabel}" for "${getDisplayLabel(column)}"`,
      title: `Clear contrast in ${getDisplayLabel(column)}: "${topLabel}" vs "${bottomLabel}"`,
      whyInteresting: `"${topLabel}" was chosen by ${topCount} respondents (${pct(topCount, total)}) while "${bottomLabel}" was chosen by only ${bottomCount} (${pct(bottomCount, total)}) — roughly a ${Math.round(ratio)}:1 difference.`,
      suggestedChart: {
        type: "bar",
        description: `Bar chart of "${getDisplayLabel(column)}" responses, sorted from most to least frequent`,
      },
      suggestedDiscussion: `This contrast makes for a clear slide. Consider whether the gap was expected, and what personal or situational factors might explain the preference for "${topLabel}" over "${bottomLabel}".`,
      confidence: ratio >= 5 ? "high" : "medium",
      supportingRef: { kind: "category_counts", column },
      score: Math.min(ratio * 11, 68),
    });
  }

  return findings;
}

// ── Detector: Cross-Category Ranking ─────────────────────────────────────────

/**
 * Resolves the ordinal sort key for a single response label.
 * "Less than ¥5,000" → 4999.5   "¥5,000–¥10,000" → 5000   "More than ¥20,000" → 20000.5
 * Returns null when no numeric content can be extracted.
 */
function labelToSortKey(label: string): number | null {
  const l = label.toLowerCase().trim();
  const lt = l.match(/(?:less\s+than|under|below)\s*[¥￥]?\s*(\d[\d,]*)/);
  if (lt) return parseInt(lt[1].replace(/,/g, ""), 10) - 0.5;
  const gt = l.match(/(?:more\s+than|over|above)\s*[¥￥]?\s*(\d[\d,]*)/);
  if (gt) return parseInt(gt[1].replace(/,/g, ""), 10) + 0.5;
  const range = l.match(/[¥￥]?\s*(\d[\d,]*)\s*[-–~〜]\s*[¥￥]?\s*\d/);
  if (range) return parseInt(range[1].replace(/,/g, ""), 10);
  const num = l.match(/[¥￥]?\s*(\d[\d,]+)/);
  if (num) return parseInt(num[1].replace(/,/g, ""), 10);
  return null;
}

const ORDINAL_TEMPLATES: string[][] = [
  ["never", "rarely", "sometimes", "often", "always"],
  ["never", "rarely", "occasionally", "sometimes", "often", "very often", "always"],
  ["not at all", "a little", "somewhat", "quite a bit", "a great deal"],
  ["strongly disagree", "disagree", "neutral", "agree", "strongly agree"],
  ["strongly disagree", "disagree", "neither agree nor disagree", "agree", "strongly agree"],
  ["very dissatisfied", "dissatisfied", "neutral", "satisfied", "very satisfied"],
  ["very low", "low", "medium", "high", "very high"],
];

/**
 * Attempts to sort the given labels into their natural ordinal order.
 * Returns null if ordinal direction cannot be determined.
 */
function inferOrdinalOrder(labels: string[]): string[] | null {
  // Numeric extraction (money, time, count)
  const withKeys = labels.map((l) => ({ label: l, key: labelToSortKey(l) }));
  if (withKeys.every((x) => x.key !== null)) {
    return withKeys.sort((a, b) => a.key! - b.key!).map((x) => x.label);
  }
  // Known Likert / frequency templates
  const lower = labels.map((l) => l.toLowerCase().trim());
  for (const tmpl of ORDINAL_TEMPLATES) {
    const positions = lower.map((l) => tmpl.indexOf(l));
    if (positions.every((p) => p >= 0)) {
      return labels
        .map((l, i) => ({ label: l, pos: positions[i] }))
        .sort((a, b) => a.pos - b.pos)
        .map((x) => x.label);
    }
  }
  return null;
}

/**
 * Weighted mean position in [0, 1] along an ordered response scale.
 * 0 = all respondents chose the lowest option; 1 = all chose the highest.
 */
function weightedMeanRank(
  counts: Record<string, number>,
  orderedLabels: string[],
  total: number
): number {
  if (orderedLabels.length <= 1 || total === 0) return 0;
  let sum = 0;
  for (let i = 0; i < orderedLabels.length; i++) {
    const count = counts[orderedLabels[i]] ?? 0;
    sum += (i / (orderedLabels.length - 1)) * count;
  }
  return sum / total;
}

/**
 * Groups result columns that share the same response option set and, when
 * ordinal direction can be determined, ranks them from highest to lowest.
 *
 * Example: five spending columns all using the same ¥ brackets are ranked
 * so the AI Coach can say "food ranks highest; transportation ranks lowest."
 *
 * Only groups with a spread ≥ 0.08 (8 ordinal percentage points) are kept —
 * below that the columns are too similar to rank meaningfully.
 */
function crossCategoryRankingFindings(
  base: BaseAnalysis,
  resultCols: string[]
): PresentationFinding[] {
  const findings: PresentationFinding[] = [];
  const total = base.totalRespondents;

  const resultCounts = base.categoryCounts.filter((c) =>
    resultCols.includes(c.column)
  );

  // Group columns whose response option sets are identical
  const byOptionKey = new Map<
    string,
    Array<{ column: string; counts: Record<string, number> }>
  >();
  for (const { column, counts } of resultCounts) {
    const key = Object.keys(counts).sort().join("|||");
    if (!byOptionKey.has(key)) byOptionKey.set(key, []);
    byOptionKey.get(key)!.push({ column, counts });
  }

  for (const group of byOptionKey.values()) {
    if (group.length < 2) continue;

    const sharedOptions = Object.keys(group[0].counts);
    const ordered = inferOrdinalOrder(sharedOptions);
    if (!ordered) continue;

    const isMoneyScale = ordered.some((l) => /¥|yen|円|\d{1,3},\d{3}/i.test(l));

    const scored = group
      .map(({ column, counts }) => ({
        column,
        displayLabel: getDisplayLabel(column),
        score: weightedMeanRank(counts, ordered, total),
      }))
      .sort((a, b) => b.score - a.score);

    const highest = scored[0];
    const lowest = scored[scored.length - 1];
    const spread = highest.score - lowest.score;
    if (spread < 0.08) continue;

    const cols = scored.map((s) => s.column);
    const colKey = cols
      .slice(0, 3)
      .map((c) => c.replace(/\W+/g, "_"))
      .join("_");

    const verbHigh = isMoneyScale ? "spend the most on" : "score highest for";
    const verbLow = isMoneyScale ? "spend the least on" : "score lowest for";

    const rankDesc =
      scored.length === 2
        ? `Students tend to ${verbHigh} ${highest.displayLabel} compared to ${lowest.displayLabel}`
        : `Among all categories, students tend to ${verbHigh} ${highest.displayLabel} and ${verbLow} ${lowest.displayLabel}`;

    findings.push({
      id: `rank_${colKey}`,
      type: "cross_category_ranking",
      headline: `${highest.displayLabel} ranked highest among ${cols.length} categories`,
      title: `Cross-category ranking: ${cols.length} categories compared`,
      whyInteresting: `${rankDesc}. This ranking shows how students distribute their priorities across different areas.`,
      suggestedChart: {
        type: "bar",
        description: `Bar charts for all ${cols.length} categories, arranged from highest to lowest ranking`,
      },
      suggestedDiscussion: `Present the categories from highest to lowest. Discuss whether this ranking was expected and what might explain why students prioritize some areas over others.`,
      confidence: spread >= 0.2 ? "medium" : "low",
      supportingRef: { kind: "category_counts_multi", columns: cols },
      score: 72 + Math.min(spread * 120, 20),
    });
  }

  return findings;
}

// ── Detector: Relationship ────────────────────────────────────────────────────

/**
 * Surfaces pivot tables where the cause-variable groups produced noticeably
 * different result-variable distributions.
 *
 * Every (cause × result) pair that clears the quality bar is kept as a
 * separate candidate — the AI Coach makes the final narrative selection.
 * The deterministic engine's job here is screening, not selection.
 */
function relationshipFindings(pivotTables: PivotTable[]): PresentationFinding[] {
  const findings: PresentationFinding[] = [];

  for (const table of pivotTables) {
    // Skip pivots where any group is too small to support a credible comparison
    if (!table.meta.recommendedForPresentation) continue;

    const strength = pivotPatternStrength(table);
    if (strength < 20) continue;

    const { colA, colB, meta } = table;
    const conf: "high" | "medium" | "low" =
      meta.balance === "balanced" && strength >= 35 ? "medium" : "low";

    findings.push({
      id: `rel_${colA}_${colB}`,
      type: "relationship",
      headline: `${getDisplayLabel(colA)} may be related to responses about ${getDisplayLabel(colB)}`,
      title: `Possible pattern between ${getDisplayLabel(colA)} and ${getDisplayLabel(colB)}`,
      whyInteresting: `Respondents in different "${getDisplayLabel(colA)}" groups showed noticeably different response patterns for "${getDisplayLabel(colB)}". This might indicate a possible tendency worth discussing.`,
      suggestedChart: {
        type: "grouped_bar",
        description: `Grouped bar chart comparing "${getDisplayLabel(colB)}" responses across each "${getDisplayLabel(colA)}" group`,
      },
      suggestedDiscussion: `Describe what the table shows — which groups leaned toward which responses. Remember to frame this as a possible tendency from a small classroom survey, not as a proven finding. Mention whether the pattern was expected or surprising.`,
      confidence: conf,
      supportingRef: { kind: "pivot", colA, colB },
      score: Math.min(strength * 0.85, 78),
    });
  }

  return findings;
}

// ── Detector: Inconclusive ────────────────────────────────────────────────────

/**
 * Identifies cause × result pairs where no meaningful pattern was found.
 * Not finding a pattern is a valid and honest research result.
 * Only the single most presentation-worthy inconclusive finding is surfaced.
 */
function inconclusiveFindings(pivotTables: PivotTable[]): PresentationFinding[] {
  return pivotTables
    .filter((t) => pivotPatternStrength(t) < 15)
    .map(({ colA, colB }) => ({
      id: `inconc_${colA}_${colB}`,
      type: "inconclusive" as const,
      headline: `No clear relationship found between ${getDisplayLabel(colA)} and ${getDisplayLabel(colB)}`,
      title: `No clear pattern found between ${getDisplayLabel(colA)} and ${getDisplayLabel(colB)}`,
      whyInteresting: `The different "${getDisplayLabel(colA)}" groups responded to "${getDisplayLabel(colB)}" in similar ways. In research, not finding a pattern is a valid and honest result worth reporting.`,
      suggestedChart: {
        type: "table" as ChartType,
        description: `Cross-tabulation table of "${getDisplayLabel(colA)}" × "${getDisplayLabel(colB)}"`,
      },
      suggestedDiscussion: `Consider saying: "We expected a difference based on ${getDisplayLabel(colA)}, but this survey did not show a clear pattern. This may mean the groups are similar in this respect — or that a larger sample would be needed to detect a difference if one exists."`,
      confidence: "low" as const,
      supportingRef: { kind: "pivot" as const, colA, colB },
      score: 30,
    }));
}

// ── Diversity enforcement ─────────────────────────────────────────────────────

/**
 * Caps each finding type so the list feels like a balanced presentation
 * outline rather than a repetitive data dump.
 *
 * Target: 1–2 overall_pattern, 1–2 comparison, 1–2 relationship, 0–1 inconclusive
 * (Total ≈ 5–7 findings)
 */
// Relationship findings are the primary analytical candidates.
// Cross-category rankings provide the comparative landscape.
// One-factor findings serve as participant profile context.
const QUOTA: Record<FindingType, number> = {
  cross_category_ranking: 2,
  overall_pattern: 2,
  comparison: 1,
  relationship: 6,
  inconclusive: 1,
};

function enforceVariety(candidates: PresentationFinding[]): PresentationFinding[] {
  const counts: Record<FindingType, number> = {
    cross_category_ranking: 0,
    overall_pattern: 0,
    comparison: 0,
    relationship: 0,
    inconclusive: 0,
  };
  const result: PresentationFinding[] = [];

  // Process highest-scoring candidates first; stop once quotas are filled.
  for (const f of [...candidates].sort((a, b) => b.score - a.score)) {
    if (counts[f.type] < QUOTA[f.type]) {
      result.push(f);
      counts[f.type]++;
    }
  }

  return result;
}

// ── Main export ───────────────────────────────────────────────────────────────

/**
 * Discovers and ranks the most presentation-worthy observations.
 *
 * Key design choices:
 * — participant-profile variables (causeColumns) are excluded from
 *   distribution findings; they only matter when they contribute to a
 *   relationship or inconclusive finding.
 * — identical patterns across 3+ result columns are merged into one finding.
 * — diversity quotas ensure the output reads like a presentation outline,
 *   not a statistics report.
 * — no LLM is called; all logic is deterministic TypeScript.
 *   Text fields will later be replaced by LLM-generated language.
 *
 * @param causeColumns  participant-profile / independent variables
 * @param resultColumns outcome / dependent variables
 */
export function discoverFindings(
  base: BaseAnalysis,
  pivotTables: PivotTable[],
  causeColumns: string[],
  resultColumns: string[]
): PresentationFinding[] {
  // If no result columns have been designated yet, fall back to all
  // categorical columns that aren't participant-profile variables.
  const effectiveResultCols =
    resultColumns.length > 0
      ? resultColumns
      : base.categoricalColumns.filter((c) => !causeColumns.includes(c));

  const candidates = [
    ...crossCategoryRankingFindings(base, effectiveResultCols),
    ...overallPatternFindings(base, causeColumns, effectiveResultCols),
    ...comparisonFindings(base, causeColumns, effectiveResultCols),
    ...relationshipFindings(pivotTables),
    ...inconclusiveFindings(pivotTables),
  ];

  // Deduplicate by id, keeping the higher-scoring version.
  const byId = new Map<string, PresentationFinding>();
  for (const f of candidates) {
    const existing = byId.get(f.id);
    if (!existing || f.score > existing.score) byId.set(f.id, f);
  }

  return enforceVariety([...byId.values()]);
}
