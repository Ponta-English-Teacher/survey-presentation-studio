import type { PresentationFinding } from "./findings";
import type { BaseAnalysis, PivotTable } from "./csv";
import type { CoachRec } from "./coach";
import type { ResearchContext } from "./research-context";
import { getDisplayLabel } from "./display";
import { toObservation } from "./semantic";
import type { ChartReadyData, SlideDraft, SlideType } from "./blueprint";

// ── Finding type → slide type ─────────────────────────────────────────────────

function findingTypeToSlideType(type: string): SlideType {
  switch (type) {
    case "cross_category_ranking": return "category_ranking";
    case "relationship":           return "relationship";
    case "inconclusive":           return "inconclusive";
    default:                       return "finding"; // overall_pattern, comparison
  }
}

// ── Slide purpose sentence ────────────────────────────────────────────────────

function buildSlidePurpose(finding: PresentationFinding): string {
  const ref = finding.supportingRef;
  if (finding.type === "relationship" && ref.kind === "pivot") {
    return `Examine whether ${getDisplayLabel(ref.colA)} affects ${getDisplayLabel(ref.colB)}`;
  }
  if (finding.type === "inconclusive" && ref.kind === "pivot") {
    return `Report that no clear pattern was found between ${getDisplayLabel(ref.colA)} and ${getDisplayLabel(ref.colB)}`;
  }
  if (finding.type === "cross_category_ranking") return "Compare categories from highest to lowest";
  if (finding.type === "comparison") return "Highlight a notable contrast within the data";
  return "Present a key pattern found in the survey";
}

// ── Chart data extraction ─────────────────────────────────────────────────────

function extractChartReadyData(
  finding: PresentationFinding,
  base: BaseAnalysis,
  allPivots: PivotTable[]
): ChartReadyData {
  const ref = finding.supportingRef;
  const total = base.totalRespondents;

  if (ref.kind === "category_counts") {
    const cat = base.categoryCounts.find((c) => c.column === ref.column);
    if (!cat) return null;
    return {
      kind: "bar",
      column: ref.column,
      displayLabel: getDisplayLabel(ref.column),
      data: cat.counts,
      total,
    };
  }

  if (ref.kind === "category_counts_multi") {
    const data = ref.columns.flatMap((col) => {
      const cat = base.categoryCounts.find((c) => c.column === col);
      return cat
        ? [{ column: col, displayLabel: getDisplayLabel(col), counts: cat.counts }]
        : [];
    });
    if (data.length === 0) return null;

    if (finding.type === "cross_category_ranking") {
      // columns are already in ranked order (highest first) from crossCategoryRankingFindings()
      return {
        kind: "ranked_bar",
        columns: ref.columns,
        displayLabels: ref.columns.map(getDisplayLabel),
        data,
        rankedHighest: data[0]?.displayLabel ?? "",
        rankedLowest: data[data.length - 1]?.displayLabel ?? "",
        total,
      };
    }

    return {
      kind: "multi_bar",
      columns: ref.columns,
      displayLabels: ref.columns.map(getDisplayLabel),
      data,
      total,
    };
  }

  if (ref.kind === "pivot") {
    const pivot = allPivots.find((t) => t.colA === ref.colA && t.colB === ref.colB);
    if (!pivot) return null;
    return {
      kind: "grouped_bar",
      causeColumn: ref.colA,
      resultColumn: ref.colB,
      causeDisplayLabel: getDisplayLabel(ref.colA),
      resultDisplayLabel: getDisplayLabel(ref.colB),
      rowLabels: pivot.rowLabels,
      colLabels: pivot.colLabels,
      cells: pivot.cells,
      rowTotals: pivot.rowTotals,
      colTotals: pivot.colTotals,
      grand: pivot.grand,
      balance: pivot.meta.balance,
    };
  }

  return null;
}

// ── Participants chart ────────────────────────────────────────────────────────

function buildParticipantsChartData(
  base: BaseAnalysis,
  causeColumns: string[]
): ChartReadyData {
  if (causeColumns.length === 0) return null;
  const data = causeColumns.flatMap((col) => {
    const cat = base.categoryCounts.find((c) => c.column === col);
    return cat
      ? [{ column: col, displayLabel: getDisplayLabel(col), counts: cat.counts }]
      : [];
  });
  if (data.length === 0) return null;
  return {
    kind: "multi_bar",
    columns: causeColumns,
    displayLabels: causeColumns.map(getDisplayLabel),
    data,
    total: base.totalRespondents,
  };
}

// ── Main export ───────────────────────────────────────────────────────────────

export function buildSlideDrafts(
  orderedFindings: PresentationFinding[],
  base: BaseAnalysis,
  allPivots: PivotTable[],
  coachRec: CoachRec,
  researchContext: ResearchContext,
  causeColumns: string[]
): SlideDraft[] {
  const slides: SlideDraft[] = [];
  let n = 1;

  // Slide 1 — Title
  slides.push({
    slideNumber: n++,
    slideType: "title",
    slidePurpose: "Introduce the research topic and research question",
    observation: researchContext.hypothesis.trim()
      ? researchContext.hypothesis.trim()
      : "A classroom survey examining student behavior and spending patterns",
    chartReadyData: null,
    findingType: "",
    confidence: "",
    suggestedChart: "None — title slide",
    suggestedDiscussion:
      "Introduce the research question and motivate the survey. Keep it brief — 1 sentence on the topic, 1 sentence on the method.",
  });

  // Slide 2 — Participants
  slides.push({
    slideNumber: n++,
    slideType: "participants",
    slidePurpose: "Describe who participated in this survey",
    observation: `${base.totalRespondents} students participated in this survey.`,
    chartReadyData: buildParticipantsChartData(base, causeColumns),
    findingType: "",
    confidence: "",
    suggestedChart:
      causeColumns.length > 0
        ? "Bar charts for each participant characteristic"
        : "Text summary",
    suggestedDiscussion:
      "State the total number of respondents and briefly describe the key participant characteristics (e.g., employment status, living situation).",
  });

  // One slide per finding in student-approved order
  for (const finding of orderedFindings) {
    slides.push({
      slideNumber: n++,
      slideType: findingTypeToSlideType(finding.type),
      slidePurpose: buildSlidePurpose(finding),
      observation: toObservation(
        finding,
        base.categoryCounts,
        base.totalRespondents,
        allPivots
      ),
      chartReadyData: extractChartReadyData(finding, base, allPivots),
      findingType: finding.type,
      confidence: finding.confidence,
      suggestedChart: finding.suggestedChart.description,
      suggestedDiscussion: finding.suggestedDiscussion,
    });
  }

  // Conclusion
  slides.push({
    slideNumber: n++,
    slideType: "conclusion",
    slidePurpose: "Summarize the findings and answer the research question",
    observation: coachRec.presentationStory,
    chartReadyData: null,
    findingType: "",
    confidence: "",
    suggestedChart: "None — text slide",
    suggestedDiscussion:
      "Bring together the main findings. State what the survey suggests about the research question. Use cautious language.",
  });

  // Limitations
  slides.push({
    slideNumber: n++,
    slideType: "limitations",
    slidePurpose: "Acknowledge the limitations of this classroom survey",
    observation:
      "This is a small classroom survey. The results may not generalize beyond this group of students.",
    chartReadyData: null,
    findingType: "",
    confidence: "",
    suggestedChart: "None — text slide",
    suggestedDiscussion:
      "Be honest about limitations: small sample size, single classroom, self-report data, possible response bias. Showing this slide demonstrates good research practice.",
  });

  return slides;
}
