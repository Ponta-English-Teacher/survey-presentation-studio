// ── Chart data shapes ─────────────────────────────────────────────────────────

export type ChartReadyData =
  | {
      kind: "bar";
      column: string;
      displayLabel: string;
      data: Record<string, number>;
      total: number;
    }
  | {
      kind: "multi_bar";
      columns: string[];
      displayLabels: string[];
      data: Array<{ column: string; displayLabel: string; counts: Record<string, number> }>;
      total: number;
    }
  | {
      kind: "ranked_bar";
      columns: string[];
      displayLabels: string[];
      data: Array<{ column: string; displayLabel: string; counts: Record<string, number> }>;
      rankedHighest: string;
      rankedLowest: string;
      total: number;
    }
  | {
      kind: "grouped_bar";
      causeColumn: string;
      resultColumn: string;
      causeDisplayLabel: string;
      resultDisplayLabel: string;
      rowLabels: string[];
      colLabels: string[];
      cells: number[][];
      rowTotals: number[];
      colTotals: number[];
      grand: number;
      balance: string;
    }
  | null;

// ── Slide types ───────────────────────────────────────────────────────────────

export type SlideType =
  | "title"
  | "participants"
  | "category_ranking"
  | "finding"
  | "relationship"
  | "inconclusive"
  | "conclusion"
  | "limitations";

// ── Deterministic draft (built locally, no AI) ────────────────────────────────

export interface SlideDraft {
  slideNumber: number;
  slideType: SlideType;
  slidePurpose: string;
  observation: string;
  chartReadyData: ChartReadyData;
  findingType: string;
  confidence: string;
  suggestedChart: string;
  suggestedDiscussion: string;
}

// ── Final blueprint (AI fills narrative fields, chartReadyData passes through) ─

export interface SlideBlueprint {
  slideNumber: number;
  slideType: SlideType;
  slidePurpose: string;
  slideQuestion: string;
  slideTitle: string;
  keyMessage: string;
  recommendedVisual: string;
  chartReadyData: ChartReadyData;
  layoutSuggestion: string;
  designInstruction: string;
  provisionalNarration: string;
}

export interface PresentationBlueprint {
  presentationTitle: string;
  overallStory: string;
  slides: SlideBlueprint[];
}
