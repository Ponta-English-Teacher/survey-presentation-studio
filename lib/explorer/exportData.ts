/**
 * Chart export — numbers as a spreadsheet-friendly table (tab-separated text
 * pastes into Excel, Google Sheets and Numbers as cells). All values come
 * straight from the engine; percentages are rounded to one decimal place.
 */
import type { GroupComparison, QuestionAnalysis } from "../engine";
import { num, pct } from "./findings";

export type Table = string[][];

function basisRows(a: QuestionAnalysis): Table {
  const rows: Table = [["Respondents", String(a.basis.respondents)], ["Answered", String(a.basis.valid)]];
  if (a.basis.missing > 0) rows.push(["No answer", String(a.basis.missing)]);
  if (a.basis.invalid > 0) rows.push(["Unusable answer", String(a.basis.invalid)]);
  return rows;
}

/** One question's results as a table, title first. */
export function analysisTable(a: QuestionAnalysis): Table {
  const { stats, basis } = a;
  const t: Table = [[a.question.header]];
  switch (stats.kind) {
    case "categorical":
      t.push(["Answer", "Count", `Percent of answered (n = ${basis.valid})`]);
      for (const o of stats.options) t.push([o.label, String(o.count), pct(o.percent)]);
      if (stats.codedSummary) {
        const s = stats.codedSummary;
        t.push([], ["Mean", num(s.mean)], ["Median", num(s.median)], ["Lowest", num(s.min)], ["Highest", num(s.max)]);
      }
      break;
    case "multiple":
      t.push(["Option", "Selected by", `Percent of answered (n = ${basis.valid})`]);
      for (const o of stats.options) t.push([o.label, String(o.count), pct(o.percent)]);
      t.push([], ["Note", "People could select more than one option, so percentages add up to more than 100%."]);
      break;
    case "numeric":
      if (stats.summary) {
        const s = stats.summary;
        t.push(["Statistic", "Value"], ["n", String(s.n)], ["Mean", num(s.mean)], ["Median", num(s.median)], ["Lowest", num(s.min)], ["Highest", num(s.max)]);
      }
      t.push([], ["Value", "Count"]);
      for (const v of stats.valueCounts) t.push([num(v.value), String(v.count)]);
      break;
    case "open_ended":
      t.push(["Response"]);
      for (const r of stats.responses) t.push([r]);
      break;
    case "metadata":
      t.push(["Different values", String(stats.distinct)]);
      break;
  }
  t.push([], ...basisRows(a));
  return t;
}

/** A group comparison as a table: one row per group, counts and within-group percentages. */
export function comparisonTable(c: GroupComparison, smallGroups: string[] = []): Table {
  const t: Table = [[`${c.target.header} — by ${c.group.header}`]];
  const first = c.groups[0]?.analysis.stats;

  if (first && (first.kind === "categorical" || first.kind === "multiple")) {
    const options = first.options.map((o) => o.label);
    t.push(["Group", "Group size", "Answered", ...options.flatMap((o) => [`${o} (count)`, `${o} (%)`])]);
    for (const g of c.groups) {
      const s = g.analysis.stats;
      const opts = s.kind === "categorical" || s.kind === "multiple" ? s.options : [];
      t.push([
        g.label,
        String(g.size),
        String(g.analysis.basis.valid),
        ...options.flatMap((o) => {
          const v = opts.find((x) => x.label === o);
          return v ? [String(v.count), pct(v.percent)] : ["0", pct(0)];
        }),
      ]);
    }
  } else if (first && first.kind === "numeric") {
    t.push(["Group", "Group size", "n", "Mean", "Median", "Lowest", "Highest"]);
    for (const g of c.groups) {
      const s = g.analysis.stats.kind === "numeric" ? g.analysis.stats.summary : null;
      t.push(s ? [g.label, String(g.size), String(s.n), num(s.mean), num(s.median), num(s.min), num(s.max)] : [g.label, String(g.size), "0", "", "", "", ""]);
    }
  } else if (first && first.kind === "open_ended") {
    t.push(["Group", "Response"]);
    for (const g of c.groups) {
      const s = g.analysis.stats;
      if (s.kind === "open_ended") for (const r of s.responses) t.push([g.label, r]);
    }
  }

  t.push([], ["Note", "Percentages are within each group (out of the people in that group who answered)."]);
  if (c.target.type === "multiple_choice") {
    t.push(["Note", "People could select more than one option, so a group's percentages add up to more than 100%."]);
  }
  if (c.groupMissing > 0) {
    t.push(["Not in any group", `${c.groupMissing} of ${c.respondents} respondents did not answer "${c.group.header}".`]);
  }
  for (const label of smallGroups) {
    const n = c.groups.find((g) => g.label === label)?.size ?? 0;
    t.push(["Small group", `${label} (${n} ${n === 1 ? "person" : "people"})`]);
  }
  t.push(["Respondents", String(c.respondents)]);
  return t;
}

/** Tab-separated text. Tabs and line breaks inside cells become spaces so every cell stays in place. */
export function toTsv(table: Table): string {
  return table.map((row) => row.map((cell) => cell.replace(/[\t\r\n]+/g, " ")).join("\t")).join("\n");
}

/** Simple HTML table (pasted alongside the text, so rich editors keep the columns). */
export function toHtmlTable(table: Table): string {
  const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  return `<table>${table.map((row) => `<tr>${row.map((c) => `<td>${esc(c)}</td>`).join("")}</tr>`).join("")}</table>`;
}

/** A safe file name from a title, e.g. "What is your gender?" → "what-is-your-gender". */
export function fileNameFor(title: string): string {
  const base = title
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[\\/:*?"<>|]+/g, "")
    .replace(/[\s_]+/g, "-")
    .replace(/[^\p{L}\p{N}-]+/gu, "")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 60);
  return `${base || "chart"}.png`;
}
