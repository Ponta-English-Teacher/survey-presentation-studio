import Papa from "papaparse";

// ── Shared types ──────────────────────────────────────────────────────────────

export interface ParsedCsv {
  headers: string[];
  rows: Record<string, string>[];
}

export type GroupBalance = "balanced" | "uneven" | "very_limited";
export type ConfidenceLevel = "high" | "medium" | "low";

/**
 * Metadata attached to every pivot table so that future AI components
 * can use it without re-deriving it from the raw counts.
 */
export interface PivotMeta {
  balance: GroupBalance;
  confidence: ConfidenceLevel;
  recommendedForPresentation: boolean;
  explanation: string;
}

export interface PivotTable {
  colA: string;
  colB: string;
  rowLabels: string[];
  colLabels: string[];
  cells: number[][];
  rowTotals: number[];
  colTotals: number[];
  grand: number;
  meta: PivotMeta;
}

export interface SurveyAnalysis {
  totalRespondents: number;
  headers: string[];
  categoricalColumns: string[];
  categoryCounts: { column: string; counts: Record<string, number> }[];
  pivotTables: PivotTable[];
}

/** Result of the base (non-pivot) analysis; includes raw rows for later pivot computation. */
export interface BaseAnalysis {
  totalRespondents: number;
  headers: string[];
  rows: Record<string, string>[];
  categoricalColumns: string[];
  categoryCounts: { column: string; counts: Record<string, number> }[];
}

// ── Core parsing ──────────────────────────────────────────────────────────────

export function parseCsv(text: string): ParsedCsv {
  const result = Papa.parse<Record<string, string>>(text, {
    header: true,
    skipEmptyLines: true,
    transformHeader: (h) => h.trim(),
    transform: (v) => v.trim(),
  });
  return {
    headers: result.meta.fields ?? [],
    rows: result.data,
  };
}

/**
 * A column is categorical when it has at least 2 distinct values,
 * no more than `maxUnique` distinct values, and its cardinality is
 * less than half the row count (to exclude free-text / ID columns).
 */
export function detectCategoricalColumns(
  headers: string[],
  rows: Record<string, string>[],
  maxUnique = 15
): string[] {
  const total = rows.length;
  return headers.filter((col) => {
    const values = rows
      .map((r) => r[col])
      .filter((v) => v !== undefined && v !== "");
    const unique = new Set(values);
    return (
      unique.size >= 2 &&
      unique.size <= maxUnique &&
      unique.size / total < 0.5
    );
  });
}

/** Returns counts sorted descending by frequency. */
export function computeCategoryCounts(
  rows: Record<string, string>[],
  column: string
): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const row of rows) {
    const val = (row[column] ?? "").trim();
    if (!val) continue;
    counts[val] = (counts[val] ?? 0) + 1;
  }
  return Object.fromEntries(
    Object.entries(counts).sort(([, a], [, b]) => b - a)
  );
}

// ── Pivot table construction ──────────────────────────────────────────────────

function buildPivotCore(
  rows: Record<string, string>[],
  colA: string,
  colB: string
): Omit<PivotTable, "meta"> {
  const rowLabels = [
    ...new Set(rows.map((r) => r[colA]).filter(Boolean)),
  ].sort();
  const colLabels = [
    ...new Set(rows.map((r) => r[colB]).filter(Boolean)),
  ].sort();

  const cells: number[][] = rowLabels.map((rLabel) =>
    colLabels.map(
      (cLabel) =>
        rows.filter((r) => r[colA] === rLabel && r[colB] === cLabel).length
    )
  );

  const rowTotals = cells.map((row) => row.reduce((a, b) => a + b, 0));
  const colTotals = colLabels.map((_, ci) =>
    cells.reduce((sum, row) => sum + row[ci], 0)
  );
  const grand = rowTotals.reduce((a, b) => a + b, 0);

  return { colA, colB, rowLabels, colLabels, cells, rowTotals, colTotals, grand };
}

/** Returns a cross-tabulation for every pair of categorical columns. */
export function computePivotTables(
  rows: Record<string, string>[],
  categoricalColumns: string[]
): Omit<PivotTable, "meta">[] {
  const tables: Omit<PivotTable, "meta">[] = [];
  for (let i = 0; i < categoricalColumns.length; i++) {
    for (let j = i + 1; j < categoricalColumns.length; j++) {
      tables.push(
        buildPivotCore(rows, categoricalColumns[i], categoricalColumns[j])
      );
    }
  }
  return tables;
}

/**
 * Returns one pivot table per (cause, result) pair.
 * A column that appears in both lists is skipped when paired with itself.
 */
export function computePivotTablesCrossed(
  rows: Record<string, string>[],
  causeColumns: string[],
  resultColumns: string[]
): Omit<PivotTable, "meta">[] {
  const tables: Omit<PivotTable, "meta">[] = [];
  for (const causeCol of causeColumns) {
    for (const resultCol of resultColumns) {
      if (causeCol === resultCol) continue;
      tables.push(buildPivotCore(rows, causeCol, resultCol));
    }
  }
  return tables;
}

// ── Balance classification ────────────────────────────────────────────────────

/**
 * Classifies a pivot table into three tiers:
 *
 * balanced      — all marginal groups are within a 2.5 : 1 ratio
 * uneven        — one group is noticeably smaller than another
 * very_limited  — one group has only 1 or 2 respondents (absolute threshold)
 *
 * These labels are designed for a classroom context where the goal is to
 * encourage honest, calibrated interpretation — not to alarm students.
 */
function classifyOnePivot(t: Omit<PivotTable, "meta">): PivotMeta {
  const allGroupSizes = [...t.rowTotals, ...t.colTotals].filter((n) => n > 0);

  if (allGroupSizes.length === 0) {
    return {
      balance: "very_limited",
      confidence: "low",
      recommendedForPresentation: false,
      explanation:
        "One category contains very few respondents. This comparison is better treated as a preliminary observation than as strong evidence.",
    };
  }

  const minSize = Math.min(...allGroupSizes);
  const maxSize = Math.max(...allGroupSizes);

  if (minSize <= 2) {
    return {
      balance: "very_limited",
      confidence: "low",
      recommendedForPresentation: false,
      explanation:
        "One category contains very few respondents. This comparison is better treated as a preliminary observation than as strong evidence.",
    };
  }

  if (minSize / maxSize < 0.4) {
    return {
      balance: "uneven",
      confidence: "medium",
      recommendedForPresentation: true,
      explanation:
        "One group is noticeably smaller than the other. Interpret differences with appropriate caution.",
    };
  }

  return {
    balance: "balanced",
    confidence: "high",
    recommendedForPresentation: true,
    explanation:
      "The groups are reasonably balanced for this classroom survey.",
  };
}

/** Attaches a `meta` classification to each pivot table. */
export function classifyPivotTables(
  tables: Omit<PivotTable, "meta">[]
): PivotTable[] {
  return tables.map((t) => ({ ...t, meta: classifyOnePivot(t) }));
}

// ── Research-Setup helpers ────────────────────────────────────────────────────

const CAUSE_KEYWORDS = [
  "gender",
  "part time",
  "live by yourself",
  "age",
  "grade",
  "year",
  "major",
];

const RESULT_KEYWORDS = [
  "spend",
  "money",
  "satisfaction",
  "preference",
  "opinion",
  "frequency",
  "time",
  "amount",
  "score",
];

/** Parse CSV and run column detection + counts, but do NOT compute pivot tables yet. */
export function analyzeBase(text: string): BaseAnalysis {
  const { headers, rows } = parseCsv(text);
  const categoricalColumns = detectCategoricalColumns(headers, rows);
  const categoryCounts = categoricalColumns.map((col) => ({
    column: col,
    counts: computeCategoryCounts(rows, col),
  }));
  return {
    totalRespondents: rows.length,
    headers,
    rows,
    categoricalColumns,
    categoryCounts,
  };
}

/** Returns categorical columns whose name matches cause keywords. */
export function detectDefaultCauses(categoricalColumns: string[]): string[] {
  return categoricalColumns.filter((col) =>
    CAUSE_KEYWORDS.some((kw) => col.toLowerCase().includes(kw))
  );
}

/** Returns categorical columns whose name matches result keywords. */
export function detectDefaultResults(categoricalColumns: string[]): string[] {
  return categoricalColumns.filter((col) =>
    RESULT_KEYWORDS.some((kw) => col.toLowerCase().includes(kw))
  );
}

// ── Convenience pipeline ──────────────────────────────────────────────────────

export function analyzeCsv(text: string): SurveyAnalysis {
  const { headers, rows } = parseCsv(text);
  const totalRespondents = rows.length;
  const categoricalColumns = detectCategoricalColumns(headers, rows);
  const categoryCounts = categoricalColumns.map((col) => ({
    column: col,
    counts: computeCategoryCounts(rows, col),
  }));
  const pivotTables = classifyPivotTables(
    computePivotTables(rows, categoricalColumns)
  );
  return { totalRespondents, headers, categoricalColumns, categoryCounts, pivotTables };
}
