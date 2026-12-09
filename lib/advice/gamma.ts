/**
 * Gamma / Felo prompt from the AI advice: slide titles, verified evidence and
 * exact chart data. It never contains "what we can say" sentences or the
 * students' own comments — the speech stays the students' work.
 */
import type { SurveyDataset } from "../engine";
import { describeQuestion } from "../engine";
import {
  analysisTable,
  comparisonTable,
  type Table,
} from "../explorer/exportData";
import type { ResearchContext } from "../research-context";
import { computeComparison } from "./comparisons";
import { titleText } from "../studio/deck";
import { buildConclusion } from "../studio/conclusion";
import type { ChosenComparison } from "./comparisons";
import type { AdviceResult } from "./types";

function rows(t: Table): string[] {
  return t
    .slice(1)
    .map((r) => (r.length ? `    ${r.join(" | ")}` : ""))
    .filter(Boolean);
}

export function graphTable(
  dataset: SurveyDataset,
  advice: AdviceResult,
  id: string,
): { title: string; table: Table } | null {
  if (/^C\d+$/.test(id)) {
    const spec = advice.comparisons.find((c) => c.id === id);
    const c = spec && computeComparison(dataset, spec);
    if (!c) return null;
    const small = c.groups.filter((g) => g.size < 5).map((g) => g.label);
    return {
      title: `${c.target.header} — by ${c.group.header}`,
      table: comparisonTable(c, small),
    };
  }
  const q = dataset.questions.find((x) => x.id === id);
  if (!q || q.type === "open_ended") return null;
  return {
    title: q.header,
    table: analysisTable(describeQuestion(dataset, q)),
  };
}

export function gammaPrompt(
  dataset: SurveyDataset,
  advice: AdviceResult,
  ctx: ResearchContext,
  chosen: ChosenComparison[] = [],
): string {
  const bar = "═".repeat(56);
  const slides: string[][] = [];
  // Title slide: a meaningful title from the topic, research question or main finding (no AI).
  const { title, subtitle } = titleText(
    ctx.topic,
    ctx.researchQuestion,
    advice.findings.map((f) => f.title),
  );
  slides.push([
    "Layout: title slide (large title, no chart)",
    `Title: ${title}`,
    ...(subtitle ? [`Subtitle: ${subtitle}`] : []),
  ]);
  // The research question and the survey itself (how many people answered).
  const rq = ctx.researchQuestion?.trim();
  const hyp = ctx.hypothesis?.trim();
  const questions = dataset.questions.filter(
    (q) => q.type !== "metadata",
  ).length;
  slides.push([
    `Title: ${rq || hyp ? "Our Research Question" : "About Our Survey"}`,
    ...(rq ? [`On-slide text: ${rq}`] : []),
    ...(hyp ? [`On-slide text: Hypothesis — ${hyp}`] : []),
    `On-slide text: Our survey: ${dataset.rows.length} respondents answered ${questions} questions`,
  ]);
  for (const f of advice.findings) {
    const s = [`Title: ${f.title}`];
    if (f.evidence.length)
      s.push("Key facts (exact):", ...f.evidence.map((e) => `  - ${e}`));
    if (f.written)
      s.push(
        `Quotes from respondents: ${f.written.quotes
          .slice(0, 2)
          .map((q) => `"${q}"`)
          .join(" ")}`,
      );
    for (const id of f.graphs) {
      const g = graphTable(dataset, advice, id);
      if (g)
        s.push(`Chart: ${g.title}`, "  Data (use exactly):", ...rows(g.table));
    }
    slides.push(s);
  }
  // Conclusion from the checked findings and the chosen comparisons (no AI).
  slides.push([
    "Title: Conclusion",
    ...buildConclusion({
      dataset,
      advice,
      researchContext: ctx,
      chosenComparisons: chosen,
    }).bullets.map((b) => `On-slide text: ${b}`),
  ]);

  return [
    bar,
    "GAMMA / FELO PRESENTATION BRIEF",
    bar,
    "",
    "Instructions:",
    `1. Create ${slides.length} slides in this order: one per section below.`,
    "2. Use every number and chart value exactly as given. Do not invent, estimate or change numbers.",
    "3. Do not write speaker notes, narration or opinions — the students will speak in their own words.",
    "4. Design: clean, modern, easy to read in a classroom; 16:9; large text; one chart per slide; consistent colours.",
    "5. Label charts clearly with percentages and the number of respondents (n) where given.",
    "",
    ...slides.flatMap((s, i) => ["─".repeat(56), `SLIDE ${i + 1}`, ...s, ""]),
  ].join("\n");
}
